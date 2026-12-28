import { saveSupplier } from "@/app/finanzas/actions";
import { financeRoute, one, result } from "@/lib/movil/admin";
import { toFormData } from "@/lib/oficina/movil";

export const POST = financeRoute(async ({ db, id, body }) => {
  await one(db.from("suppliers").select("id").eq("id", id).maybeSingle());
  return result(await saveSupplier(id, toFormData(body)));
});
