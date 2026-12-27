import { DRAFT_STATUS_LABELS } from "@/lib/mailing/data";
import { adminRoute, one, rows } from "@/lib/movil/admin";
import { fail } from "@/lib/oficina/movil";

export const GET = adminRoute(async ({ db }) => {
  const [brands, drafts] = await Promise.all([
    rows(db.from("mail_brands").select("id, name").order("created_at")),
    rows(
      db
        .from("mail_drafts")
        .select("id, brand_id, title, subject, status, updated_at, sent_at, scheduled_at")
        .order("updated_at", { ascending: false })
        .limit(100),
    ),
  ]);
  const names = new Map(brands.map((b) => [b.id, b.name]));
  return {
    brands,
    mails: drafts.map((d) => ({
      id: d.id,
      title: d.title,
      brandName: names.get(d.brand_id) ?? "",
      subject: d.subject,
      status: d.status,
      statusLabel: DRAFT_STATUS_LABELS[d.status] ?? d.status,
      at: (d.status === "enviada" ? d.sent_at : d.status === "programada" ? d.scheduled_at : null) ?? d.updated_at,
    })),
  };
});

export const POST = adminRoute(async ({ db, body }) => {
  if (typeof body.brand_id !== "string") return fail("Elige la marca.", 400);
  const draft = await one(
    db.from("mail_drafts").insert({ brand_id: body.brand_id }).select("id").maybeSingle(),
  );
  return { ok: true, id: draft.id };
});
