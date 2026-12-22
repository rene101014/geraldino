"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import * as brevo from "@/lib/mailing/brevo";
import { requireAdmin, type MailBrand } from "@/lib/mailing/data";

type Result<T = undefined> = { ok: true; data?: T } | { ok: false; error: string };

function fail(err: unknown): { ok: false; error: string } {
  return { ok: false, error: err instanceof Error ? err.message : "Error desconocido" };
}

// ───────────────────────── Correos ─────────────────────────

export async function createDraft(brandId: string) {
  const { supabase } = await requireAdmin();
  const { data, error } = await supabase
    .from("mail_drafts")
    .insert({ brand_id: brandId })
    .select("id")
    .single();
  if (error || !data) throw new Error(`No se pudo crear el correo: ${error?.message}`);
  redirect(`/admin/mailing/${data.id}`);
}

export async function deleteDraft(id: string) {
  const { supabase } = await requireAdmin();
  const { error } = await supabase.from("mail_drafts").delete().eq("id", id);
  if (error) throw new Error(`No se pudo borrar: ${error.message}`);
  revalidatePath("/admin/mailing");
  redirect("/admin/mailing");
}

async function loadForSend(id: string) {
  const { supabase } = await requireAdmin();
  const { data: draft } = await supabase
    .from("mail_drafts")
    .select("*, mail_brands(*)")
    .eq("id", id)
    .single();
  if (!draft || !draft.mail_brands) throw new Error("Correo no encontrado");
  if (!draft.html || !draft.subject) throw new Error("Primero pídele el correo a la IA.");
  return { supabase, draft, brand: draft.mail_brands as MailBrand };
}

/** Crea o actualiza la campaña en Brevo con el contenido actual del correo. */
async function syncCampaign(
  draft: { brevo_campaign_id: number | null; title: string; subject: string | null; preview_text: string | null; html: string | null },
  brand: MailBrand,
  listId: number,
) {
  return brevo.upsertCampaign(brand.brevo_key_env, draft.brevo_campaign_id, {
    name: draft.title,
    subject: draft.subject ?? "",
    previewText: draft.preview_text ?? "",
    senderName: brand.sender_name,
    senderEmail: brand.sender_email,
    replyTo: brand.reply_to || brand.sender_email,
    listId,
    html: draft.html ?? "",
  });
}

export async function getLists(brandId: string): Promise<Result<brevo.BrevoList[]>> {
  try {
    const { supabase } = await requireAdmin();
    const { data: brand } = await supabase
      .from("mail_brands")
      .select("brevo_key_env")
      .eq("id", brandId)
      .single();
    if (!brand) throw new Error("Marca no encontrada");
    return { ok: true, data: await brevo.getLists(brand.brevo_key_env) };
  } catch (err) {
    return fail(err);
  }
}

const EmailList = z.array(z.string().email()).min(1).max(10);

export async function sendTestAction(
  id: string,
  listId: number,
  emails: string[],
): Promise<Result> {
  try {
    const to = EmailList.parse(emails);
    const { supabase, draft, brand } = await loadForSend(id);
    if (draft.status !== "borrador") throw new Error("Este correo ya no es un borrador.");
    const campaignId = await syncCampaign(draft, brand, listId);
    await supabase
      .from("mail_drafts")
      .update({ brevo_campaign_id: campaignId, list_id: listId })
      .eq("id", id);
    await brevo.sendTest(brand.brevo_key_env, campaignId, to);
    revalidatePath(`/admin/mailing/${id}`);
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

export async function sendNowAction(id: string, listId: number): Promise<Result> {
  try {
    const { supabase, draft, brand } = await loadForSend(id);
    if (draft.status !== "borrador") throw new Error("Este correo ya se envió o está programado.");
    const campaignId = await syncCampaign(draft, brand, listId);
    await supabase
      .from("mail_drafts")
      .update({ brevo_campaign_id: campaignId, list_id: listId })
      .eq("id", id);
    await brevo.sendNow(brand.brevo_key_env, campaignId);
    await supabase
      .from("mail_drafts")
      .update({ status: "enviada", sent_at: new Date().toISOString() })
      .eq("id", id);
    revalidatePath(`/admin/mailing/${id}`);
    revalidatePath("/admin/mailing");
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

export async function scheduleAction(
  id: string,
  listId: number,
  isoDate: string,
): Promise<Result> {
  try {
    const when = new Date(isoDate);
    if (Number.isNaN(when.getTime()) || when.getTime() < Date.now() + 2 * 60_000) {
      throw new Error("Elige una fecha y hora al menos 2 minutos en el futuro.");
    }
    const { supabase, draft, brand } = await loadForSend(id);
    if (draft.status !== "borrador") throw new Error("Este correo ya se envió o está programado.");
    const campaignId = await syncCampaign(draft, brand, listId);
    await brevo.schedule(brand.brevo_key_env, campaignId, when.toISOString());
    await supabase
      .from("mail_drafts")
      .update({
        brevo_campaign_id: campaignId,
        list_id: listId,
        status: "programada",
        scheduled_at: when.toISOString(),
      })
      .eq("id", id);
    revalidatePath(`/admin/mailing/${id}`);
    revalidatePath("/admin/mailing");
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

export async function getStatsAction(id: string): Promise<Result<brevo.CampaignStats>> {
  try {
    const { supabase } = await requireAdmin();
    const { data: draft } = await supabase
      .from("mail_drafts")
      .select("brevo_campaign_id, status, mail_brands(brevo_key_env)")
      .eq("id", id)
      .single();
    if (!draft?.brevo_campaign_id || !draft.mail_brands) {
      throw new Error("Este correo todavía no está en Brevo.");
    }
    const stats = await brevo.getCampaignStats(
      draft.mail_brands.brevo_key_env,
      draft.brevo_campaign_id,
    );
    // Si estaba programada y Brevo ya la mandó, la marcamos como enviada.
    if (draft.status === "programada" && stats.status === "sent") {
      await supabase
        .from("mail_drafts")
        .update({ status: "enviada", sent_at: stats.sentDate ?? new Date().toISOString() })
        .eq("id", id);
    }
    return { ok: true, data: stats };
  } catch (err) {
    return fail(err);
  }
}

// ───────────────────────── Marcas ─────────────────────────

const BrandInput = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(1, "Ponle nombre a la marca"),
  style_guide: z.string().max(20000).default(""),
  example_html: z.string().max(200000).optional().nullable(),
  sender_name: z.string().trim().min(1, "Falta el nombre del remitente"),
  sender_email: z.string().trim().email("Correo del remitente inválido"),
  reply_to: z.string().trim().email().optional().or(z.literal("")),
  brevo_key_env: z
    .string()
    .trim()
    .regex(/^BREVO_API_KEY(_[A-Z0-9]+)?$/, "Debe ser BREVO_API_KEY o BREVO_API_KEY_ALGO"),
  default_list_id: z.coerce.number().int().positive().optional().nullable(),
  test_email: z.string().trim().email().optional().or(z.literal("")),
});

export async function saveBrand(input: z.input<typeof BrandInput>): Promise<Result<string>> {
  try {
    const { supabase } = await requireAdmin();
    const v = BrandInput.parse(input);
    const row = {
      name: v.name,
      style_guide: v.style_guide,
      example_html: v.example_html?.trim() ? v.example_html : null,
      sender_name: v.sender_name,
      sender_email: v.sender_email,
      reply_to: v.reply_to || null,
      brevo_key_env: v.brevo_key_env,
      default_list_id: v.default_list_id ?? null,
      test_email: v.test_email || null,
    };
    const q = v.id
      ? supabase.from("mail_brands").update(row).eq("id", v.id).select("id").single()
      : supabase.from("mail_brands").insert(row).select("id").single();
    const { data, error } = await q;
    if (error || !data) throw new Error(error?.message ?? "No se pudo guardar");
    revalidatePath("/admin/mailing");
    revalidatePath("/admin/mailing/marcas");
    return { ok: true, data: data.id };
  } catch (err) {
    if (err instanceof z.ZodError) return { ok: false, error: err.issues[0]?.message ?? "Datos inválidos" };
    return fail(err);
  }
}
