import { unwrap } from "@/lib/data/fetch-or-throw";
import { createClient } from "@/lib/supabase/server";

/** Lo que el formulario de factura necesita para llenar clientes y precios. */
export async function invoiceFormData() {
  const db = await createClient();
  const [clients, services, prices] = await Promise.all([
    db.from("crm_accounts").select("id, name, rnc, is_foreign, credit_days").order("name"),
    db.from("billing_services").select("id, name, price_dop, price_usd, taxable").eq("active", true).order("name"),
    db.from("client_prices").select("*"),
  ]);
  return {
    clients: unwrap(clients, "los clientes") ?? [],
    services: unwrap(services, "los servicios") ?? [],
    prices: unwrap(prices, "los precios") ?? [],
  };
}
export type InvoiceFormData = Awaited<ReturnType<typeof invoiceFormData>>;

/** Cuentas a las que puede ir un gasto: equipos (12xx), costos y gastos. */
export async function expenseAccounts() {
  const db = await createClient();
  const accounts = unwrap(await db.from("ledger_accounts").select("*").order("code"), "las cuentas") ?? [];
  return accounts.filter((a) => /^(12|5|6)/.test(a.code));
}
