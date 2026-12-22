import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import type { ChatMessage } from "@/lib/mailing/shared";
export type { ChatMessage };

// Generación del correo con Claude. Cada turno recibe la conversación previa
// (solo texto), el HTML actual del correo y el pedido nuevo, y devuelve el
// correo completo otra vez (asunto, preview y HTML) más una respuesta corta.

const MODEL = "claude-opus-5-5";
// Precios por millón de tokens (USD) de Claude Opus 5.5, para estimar el costo.
const PRICE = { input: 4, output: 20, cacheWrite: 5, cacheRead: 0.2 };


export type Brand = {
  name: string;
  style_guide: string;
  example_html: string | null;
  sender_name: string;
};

export const EmailResult = z.object({
  reply: z.string(),
  title: z.string(),
  subject: z.string(),
  preview_text: z.string(),
  html: z.string(),
});
export type EmailResult = z.infer<typeof EmailResult>;

const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["reply", "title", "subject", "preview_text", "html"],
  properties: {
    reply: {
      type: "string",
      description:
        "Respuesta corta al usuario en español: qué hiciste o cambiaste y, si falta un dato importante, la pregunta. Sin HTML.",
    },
    title: {
      type: "string",
      description: "Nombre interno de la campaña, ej. 'FINAL CHAPTER - Mesas 10%'.",
    },
    subject: { type: "string", description: "Asunto del correo." },
    preview_text: {
      type: "string",
      description: "Texto de vista previa que se ve en la bandeja de entrada.",
    },
    html: {
      type: "string",
      description: "El documento HTML completo del correo, listo para enviar.",
    },
  },
} as const;

function systemPrompt(brand: Brand): string {
  return `Eres el diseñador y redactor de email marketing de la marca "${brand.name}". Trabajas dentro del panel de administración: el usuario te pide un correo en lenguaje natural (como se lo pediría a una persona) y tú entregas el correo terminado. Él ve la vista previa al lado y te pide cambios; en cada turno devuelves el correo COMPLETO otra vez, con los cambios aplicados y sin tocar lo que no pidió.

## Reglas del HTML (para que se vea bien en Gmail, Outlook, Apple Mail y celular)
- Documento completo: <!DOCTYPE html>, <meta charset="UTF-8">, viewport, y si el diseño es oscuro <meta name="color-scheme" content="dark">.
- Maquetación con <table role="presentation">, ancho 600px centrado, estilos EN LÍNEA. Un solo <style> en <head> solo para la media query de celular (max-width: 620px): contenedor al 100%, márgenes laterales de ~22px, títulos más pequeños y columnas una debajo de otra.
- Nada de JavaScript, formularios, fuentes externas, CSS externo, flexbox ni grid. Fuentes: Georgia para serif y la pila del sistema (-apple-system, Segoe UI, Helvetica, Arial) para sans-serif.
- Botones como <table> con celda de color y un <a> dentro (no <button>).
- Imágenes solo con URLs https absolutas que te hayan dado (o las de la guía de la marca), con width, alt descriptivo y style="display:block; width:100%; height:auto". No inventes URLs de imágenes.
- Justo después de <body>, el texto de vista previa en un <div> oculto (display:none; max-height:0; overflow:hidden; opacity:0).
- Siempre un pie con el enlace de baja usando exactamente {{ unsubscribe }} como href. No uses otras variables {{ }}.
- Enlaces de WhatsApp: https://wa.me/<número con código de país, sin signos>?text=<mensaje codificado para URL>.

## Redacción
- Sigue la guía de la marca (tono, colores, estructura, firma). Si hay un correo de ejemplo, úsalo como referencia de estilo, no lo copies.
- Español natural, frases cortas, un solo llamado a la acción principal. El asunto, corto y con gancho (menos de ~50 caracteres si se puede); el texto de vista previa lo complementa, no lo repite.
- No inventes datos (precios, fechas, lugares, teléfonos, condiciones). Usa solo lo que el usuario dijo, lo que está en la guía o en el correo actual. Si falta algo importante, arma el correo con lo que hay, marca el hueco visiblemente como [FALTA: ...] y pregúntalo en "reply".
- Haz las cuentas bien (descuentos, precio por persona) y revísalas.
- En "reply" sé breve: 1 a 3 frases. No pegues HTML ahí.

## Guía de la marca
${brand.style_guide || "(sin guía todavía: usa un estilo limpio y profesional)"}

Remitente: ${brand.sender_name}
${brand.example_html ? `\n## Correo de ejemplo de la marca\n${brand.example_html}` : ""}`;
}

type ImageBlock = Anthropic.Beta.Messages.BetaImageBlockParam;
type TextBlock = Anthropic.Beta.Messages.BetaTextBlockParam;

function buildMessages(
  history: ChatMessage[],
  currentHtml: string | null,
  request: string,
  images: string[],
): Anthropic.Beta.Messages.BetaMessageParam[] {
  const msgs: Anthropic.Beta.Messages.BetaMessageParam[] = history.map((m) => ({
    role: m.role,
    content:
      m.role === "user" && m.images?.length
        ? `${m.text}\n\n(Imágenes que subí: ${m.images.join(" , ")})`
        : m.text,
  }));

  const content: (ImageBlock | TextBlock)[] = images.map((url) => ({
    type: "image",
    source: { type: "url", url },
  }));
  const parts: string[] = [];
  if (images.length) {
    parts.push(
      `Imágenes que acabo de subir (úsalas con estas URLs exactas):\n${images.join("\n")}`,
    );
  }
  parts.push(
    currentHtml
      ? `Correo actual (HTML):\n${currentHtml}`
      : "Todavía no hay correo: este es el primero.",
  );
  parts.push(`Pedido: ${request}`);
  content.push({ type: "text", text: parts.join("\n\n") });
  msgs.push({ role: "user", content });
  return msgs;
}

export type GenerateOutcome = { result: EmailResult; costUsd: number };

export async function generateEmail(opts: {
  brand: Brand;
  history: ChatMessage[];
  currentHtml: string | null;
  request: string;
  images: string[];
  onProgress: (chars: number) => void;
  signal?: AbortSignal;
}): Promise<GenerateOutcome> {
  const client = new Anthropic(); // lee ANTHROPIC_API_KEY del entorno

  const stream = client.beta.messages.stream(
    {
      model: MODEL,
      max_tokens: 64000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: {
        effort: "medium",
        format: { type: "json_schema", schema: SCHEMA },
      },
      system: [
        {
          type: "text",
          text: systemPrompt(opts.brand),
          cache_control: { type: "ephemeral" },
        },
      ],
      messages: buildMessages(
        opts.history,
        opts.currentHtml,
        opts.request,
        opts.images,
      ),
    },
    { signal: opts.signal },
  );

  let chars = 0;
  let last = 0;
  stream.on("text", (delta) => {
    chars += delta.length;
    if (chars - last > 400) {
      last = chars;
      opts.onProgress(chars);
    }
  });

  const message = await stream.finalMessage();

  if (message.stop_reason === "refusal") {
    throw new Error("La IA no quiso generar este correo. Prueba a reformular el pedido.");
  }
  if (message.stop_reason === "max_tokens") {
    throw new Error("El correo salió demasiado largo y se cortó. Pide una versión más corta.");
  }

  const text = message.content
    .filter((b) => b.type === "text")
    .map((b) => (b as { text: string }).text)
    .join("");
  let parsed: EmailResult;
  try {
    parsed = EmailResult.parse(JSON.parse(text));
  } catch {
    throw new Error("La respuesta de la IA vino incompleta. Inténtalo otra vez.");
  }
  if (!/<html[\s>]/i.test(parsed.html)) {
    throw new Error("La IA no devolvió un correo HTML válido. Inténtalo otra vez.");
  }

  const u = message.usage;
  const costUsd =
    ((u.input_tokens ?? 0) * PRICE.input +
      (u.output_tokens ?? 0) * PRICE.output +
      (u.cache_creation_input_tokens ?? 0) * PRICE.cacheWrite +
      (u.cache_read_input_tokens ?? 0) * PRICE.cacheRead) /
    1_000_000;

  return { result: parsed, costUsd };
}
