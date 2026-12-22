// Cliente mínimo de la API v3 de Brevo. Cada marca guarda el NOMBRE de la
// variable de entorno con su API key (BREVO_API_KEY o BREVO_API_KEY_<MARCA>);
// la key real solo vive en Vercel y nunca sale del servidor.

const BASE = "https://api.brevo.com/v3";
const KEY_ENV_PATTERN = /^BREVO_API_KEY(_[A-Z0-9]+)?$/;

export class BrevoError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

function apiKey(keyEnv: string): string {
  if (!KEY_ENV_PATTERN.test(keyEnv)) {
    throw new BrevoError(`Nombre de variable no permitido: ${keyEnv}`, 400);
  }
  const key = process.env[keyEnv];
  if (!key) {
    throw new BrevoError(
      `Falta la variable ${keyEnv} en Vercel. Agrégala con la API key de Brevo de esta marca.`,
      500,
    );
  }
  return key;
}

async function brevo<T>(
  keyEnv: string,
  path: string,
  init: { method?: string; body?: unknown } = {},
): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    method: init.method ?? "GET",
    headers: {
      "api-key": apiKey(keyEnv),
      accept: "application/json",
      ...(init.body ? { "content-type": "application/json" } : {}),
    },
    body: init.body ? JSON.stringify(init.body) : undefined,
    cache: "no-store",
  });
  if (!res.ok) {
    let detail = "";
    try {
      const j = (await res.json()) as { message?: string; code?: string };
      detail = j.message ?? j.code ?? "";
    } catch {
      /* respuesta sin cuerpo */
    }
    if (detail.toLowerCase().includes("unrecognised ip")) {
      detail =
        "Brevo bloqueó la IP del servidor. Desactiva el bloqueo por IP para Claves API en app.brevo.com/security/authorised_ips.";
    }
    throw new BrevoError(detail || `Brevo respondió ${res.status}`, res.status);
  }
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

export type BrevoList = { id: number; name: string; totalSubscribers: number };

export async function getLists(keyEnv: string): Promise<BrevoList[]> {
  const out: BrevoList[] = [];
  for (let offset = 0; offset < 1000; offset += 50) {
    const r = await brevo<{
      lists?: { id: number; name: string; uniqueSubscribers?: number; totalSubscribers?: number }[];
    }>(keyEnv, `/contacts/lists?limit=50&offset=${offset}`);
    const page = r?.lists ?? [];
    // En el listado, totalSubscribers viene en 0; el conteo real es uniqueSubscribers.
    out.push(
      ...page.map((l) => ({
        id: l.id,
        name: l.name,
        totalSubscribers: l.uniqueSubscribers ?? l.totalSubscribers ?? 0,
      })),
    );
    if (page.length < 50) break;
  }
  return out;
}

export type CampaignInput = {
  name: string;
  subject: string;
  previewText: string;
  senderName: string;
  senderEmail: string;
  replyTo: string;
  listId: number;
  html: string;
};

function campaignBody(c: CampaignInput) {
  return {
    name: c.name,
    subject: c.subject,
    previewText: c.previewText,
    sender: { name: c.senderName, email: c.senderEmail },
    replyTo: c.replyTo,
    recipients: { listIds: [c.listId] },
    htmlContent: c.html,
  };
}

/** Crea la campaña en Brevo, o la actualiza si ya existe. Devuelve su ID. */
export async function upsertCampaign(
  keyEnv: string,
  existingId: number | null,
  c: CampaignInput,
): Promise<number> {
  if (existingId) {
    await brevo(keyEnv, `/emailCampaigns/${existingId}`, {
      method: "PUT",
      body: campaignBody(c),
    });
    return existingId;
  }
  const r = await brevo<{ id: number }>(keyEnv, "/emailCampaigns", {
    method: "POST",
    body: campaignBody(c),
  });
  return r.id;
}

export async function sendTest(keyEnv: string, id: number, emails: string[]) {
  await brevo(keyEnv, `/emailCampaigns/${id}/sendTest`, {
    method: "POST",
    body: { emailTo: emails },
  });
}

export async function sendNow(keyEnv: string, id: number) {
  await brevo(keyEnv, `/emailCampaigns/${id}/sendNow`, { method: "POST" });
}

export async function schedule(keyEnv: string, id: number, isoDate: string) {
  await brevo(keyEnv, `/emailCampaigns/${id}`, {
    method: "PUT",
    body: { scheduledAt: isoDate },
  });
}

export type CampaignStats = {
  status: string;
  sentDate: string | null;
  sent: number;
  delivered: number;
  uniqueViews: number;
  uniqueClicks: number;
  unsubscriptions: number;
  hardBounces: number;
  softBounces: number;
};

export async function getCampaignStats(
  keyEnv: string,
  id: number,
): Promise<CampaignStats> {
  const r = await brevo<{
    status: string;
    sentDate?: string;
    statistics?: { globalStats?: Partial<CampaignStats> };
  }>(keyEnv, `/emailCampaigns/${id}?statistics=globalStats`);
  const g = r.statistics?.globalStats ?? {};
  return {
    status: r.status,
    sentDate: r.sentDate ?? null,
    sent: g.sent ?? 0,
    delivered: g.delivered ?? 0,
    uniqueViews: g.uniqueViews ?? 0,
    uniqueClicks: g.uniqueClicks ?? 0,
    unsubscriptions: g.unsubscriptions ?? 0,
    hardBounces: g.hardBounces ?? 0,
    softBounces: g.softBounces ?? 0,
  };
}
