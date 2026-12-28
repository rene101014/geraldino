import { unwrap } from "@/lib/data/fetch-or-throw";
import type { Invoice, InvoiceLine } from "@/lib/finanzas/shared";
import type { Draft } from "@/lib/finanzas/validation";
import { build606, type Purchase } from "@/lib/finanzas/dgii606";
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

/** El 606 de un mes ("2026-12"). */
export async function load606(month: string) {
  const db = await createClient();
  const [rows, company] = await Promise.all([
    db.rpc("report_606", { p_month: `${month}-01` }),
    db.from("company_settings").select("rnc").single(),
  ]);
  return build606(unwrap(company, "los datos de la empresa")!.rnc, month, unwrap(rows, "las compras") as unknown as Purchase[]);
}

/** Un borrador guardado, como lo espera el formulario. */
export const draftOf = (i: Invoice, lines: InvoiceLine[]): Draft => ({
  account_id: i.account_id ?? "",
  quote_id: i.quote_id,
  ecf_type: i.ecf_type as Draft["ecf_type"],
  currency: i.currency as Draft["currency"],
  exchange_rate: i.currency === "USD" ? String(i.exchange_rate) : "",
  issue_date: i.issue_date,
  credit_days: i.credit_days,
  discount: i.discount ? String(i.discount) : "",
  notes: i.notes ?? "",
  lines: lines.map((l) => ({
    service_id: l.service_id ?? "",
    description: l.description,
    quantity: String(l.quantity),
    unit_price: String(l.unit_price),
    taxable: l.taxable,
  })),
});
