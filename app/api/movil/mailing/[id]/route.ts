import { z } from "zod";
import { scheduleAction, sendNowAction, sendTestAction } from "@/app/admin/(dashboard)/mailing/actions";
import { DRAFT_STATUS_LABELS } from "@/lib/mailing/data";
import type { ChatMessage } from "@/lib/mailing/shared";
import { adminRoute, changed, one } from "@/lib/movil/admin";
import { fail } from "@/lib/oficina/movil";

export const maxDuration = 60;

export const GET = adminRoute(async ({ db, id }) => {
  const d = await one(db.from("mail_drafts").select("*").eq("id", id).maybeSingle());
  const brand = await one(
    db.from("mail_brands").select("name, default_list_id, test_email").eq("id", d.brand_id).maybeSingle(),
  );
  return {
    id: d.id,
    title: d.title,
    brandName: brand.name,
    subject: d.subject,
    previewText: d.preview_text,
    html: d.html,
    status: d.status,
    statusLabel: DRAFT_STATUS_LABELS[d.status] ?? d.status,
    at: (d.status === "enviada" ? d.sent_at : d.status === "programada" ? d.scheduled_at : null) ?? d.updated_at,
    messages: ((d.messages ?? []) as unknown as ChatMessage[]).map((m) => ({
      role: m.role,
      text: m.text,
      images: m.images ?? [],
    })),
    listId: d.list_id ?? brand.default_list_id,
    testEmail: brand.test_email,
    costUsd: Number(d.ai_cost_usd),
  };
});

const sending = z.discriminatedUnion("action", [
  z.object({ action: z.literal("prueba"), list_id: z.number().int().positive(), emails: z.array(z.string()) }),
  z.object({ action: z.literal("enviar"), list_id: z.number().int().positive() }),
  z.object({ action: z.literal("programar"), list_id: z.number().int().positive(), date: z.string() }),
]);

export const POST = adminRoute(async ({ db, id, body }) => {
  if (body.action === "borrar") {
    return changed(db.from("mail_drafts").delete().eq("id", id).select("id"));
  }
  const parsed = sending.safeParse(body);
  if (!parsed.success) return fail("Datos inválidos.", 400);
  const d = parsed.data;
  if (d.action === "prueba" && !z.array(z.email()).min(1).max(10).safeParse(d.emails).success) {
    return fail("Revisa el correo de la prueba.", 422);
  }
  const r =
    d.action === "prueba"
      ? await sendTestAction(id, d.list_id, d.emails)
      : d.action === "enviar"
        ? await sendNowAction(id, d.list_id)
        : await scheduleAction(id, d.list_id, d.date);
  return r.ok ? { ok: true } : fail(r.error, 422);
});
