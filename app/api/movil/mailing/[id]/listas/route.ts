import { getLists } from "@/app/admin/(dashboard)/mailing/actions";
import { adminRoute, one } from "@/lib/movil/admin";
import { fail } from "@/lib/oficina/movil";

// Listas de contactos de Brevo de la marca de este correo.
export const GET = adminRoute(async ({ db, id }) => {
  const d = await one(db.from("mail_drafts").select("brand_id").eq("id", id).maybeSingle());
  const r = await getLists(d.brand_id);
  if (!r.ok) return fail(r.error, 422);
  return { lists: (r.data ?? []).map((l) => ({ id: l.id, name: l.name, contacts: l.totalSubscribers })) };
});
