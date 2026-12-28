import { saveInvoice } from "@/app/finanzas/actions";
import type { Draft } from "@/lib/finanzas/validation";
import { financeRoute, result, rows } from "@/lib/movil/admin";
import { invoiceCard } from "@/lib/movil/finanzas";

export const GET = financeRoute(async ({ db }) => {
  const [list, clients] = await Promise.all([
    rows(db.from("invoices").select("*").order("created_at", { ascending: false }).limit(300)),
    rows(db.from("crm_accounts").select("id, name")),
  ]);
  const names = new Map(clients.map((c) => [c.id, c.name]));
  return { invoices: list.map((i) => invoiceCard(i, names)) };
});

// La acción revisa cada campo: aquí llega lo que mande la app.
export const POST = financeRoute(async ({ body }) =>
  result(await saveInvoice(null, { quote_id: null, ...(body.draft as Partial<Draft>) } as Draft)),
);
