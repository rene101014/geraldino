import { NextResponse } from "next/server";
import { z } from "zod";
import { generateEmail, type ChatMessage } from "@/lib/mailing/ai";
import { isMailingImageUrl, requireAdmin } from "@/lib/mailing/data";

// Generar un correo puede tardar 1-2 minutos: la respuesta va por streaming
// (NDJSON) con el progreso, y al final el borrador guardado.
export const maxDuration = 300;

const Body = z.object({
  text: z.string().trim().min(1).max(8000),
  images: z.array(z.string().url()).max(6).default([]),
});

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;

  let ctx: Awaited<ReturnType<typeof requireAdmin>>;
  try {
    ctx = await requireAdmin();
  } catch {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }
  const { supabase } = ctx;

  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Pedido inválido" }, { status: 400 });
  }
  const { text, images } = parsed.data;
  if (images.some((u) => !isMailingImageUrl(u))) {
    return NextResponse.json({ error: "Imagen no permitida" }, { status: 400 });
  }
  if (!process.env.ANTHROPIC_API_KEY) {
    return NextResponse.json(
      { error: "Falta ANTHROPIC_API_KEY en las variables de entorno." },
      { status: 500 },
    );
  }

  const { data: draft } = await supabase
    .from("mail_drafts")
    .select("*, mail_brands(*)")
    .eq("id", id)
    .single();
  if (!draft || !draft.mail_brands) {
    return NextResponse.json({ error: "Correo no encontrado" }, { status: 404 });
  }
  if (draft.status !== "borrador") {
    return NextResponse.json(
      { error: "Este correo ya se envió o está programado; crea uno nuevo." },
      { status: 409 },
    );
  }

  const history = (draft.messages ?? []) as unknown as ChatMessage[];
  const brand = draft.mail_brands;
  const encoder = new TextEncoder();

  const body = new ReadableStream({
    async start(controller) {
      const send = (obj: unknown) =>
        controller.enqueue(encoder.encode(JSON.stringify(obj) + "\n"));
      try {
        send({ type: "progress", chars: 0 });
        const { result, costUsd } = await generateEmail({
          brand,
          history,
          currentHtml: draft.html,
          request: text,
          images,
          onProgress: (chars) => send({ type: "progress", chars }),
          signal: request.signal,
        });

        const now = new Date().toISOString();
        const messages: ChatMessage[] = [
          ...history,
          { role: "user", text, images: images.length ? images : undefined, at: now },
          { role: "assistant", text: result.reply, at: now },
        ];
        const { data: saved, error } = await supabase
          .from("mail_drafts")
          .update({
            messages: messages as unknown as never,
            title: result.title,
            subject: result.subject,
            preview_text: result.preview_text,
            html: result.html,
            ai_cost_usd: Number(draft.ai_cost_usd) + costUsd,
          })
          .eq("id", id)
          .select("*")
          .single();
        if (error) throw new Error(`No se pudo guardar: ${error.message}`);
        send({ type: "done", draft: saved, costUsd });
      } catch (err) {
        const message = err instanceof Error ? err.message : "Error desconocido";
        console.error("[mailing/chat]", message);
        send({ type: "error", message });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(body, {
    headers: {
      "content-type": "application/x-ndjson; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}
