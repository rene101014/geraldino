import { saveSupplier } from "@/app/finanzas/actions";
import { financeRoute, result, rows } from "@/lib/movil/admin";
import { supplierCard } from "@/lib/movil/finanzas";
import { toFormData } from "@/lib/oficina/movil";

export const GET = financeRoute(async ({ db }) => ({
  suppliers: (await rows(db.from("suppliers").select("*").order("active", { ascending: false }).order("name"))).map(supplierCard),
}));

export const POST = financeRoute(async ({ body }) => result(await saveSupplier(null, toFormData(body))));
