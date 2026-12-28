import { expenseAccounts, invoiceFormData } from "@/lib/finanzas/load";
import { DEPOSIT_ACCOUNTS, DGII_EXPENSE_TYPES, ECF_TYPES, SOURCE_ACCOUNTS, SUPPLIER_KINDS, WITHHOLDINGS } from "@/lib/finanzas/shared";
import { financeRoute, rows } from "@/lib/movil/admin";
import { supplierCard } from "@/lib/movil/finanzas";

const options = (list: readonly (readonly [string, string, ...string[]])[]) => list.map(([id, name]) => ({ id, name }));

// Todo lo que necesitan los formularios de finanzas.
export const GET = financeRoute(async ({ db }) => {
  const [form, accounts, suppliers] = await Promise.all([
    invoiceFormData(),
    expenseAccounts(),
    rows(db.from("suppliers").select("*").eq("active", true).order("name")),
  ]);
  return {
    clients: form.clients.map((c) => ({ id: c.id, name: c.name, fiscal: !!c.rnc && !c.is_foreign, creditDays: c.credit_days })),
    services: form.services.map((s) => ({ id: s.id, name: s.name, dop: s.price_dop, usd: s.price_usd, taxable: s.taxable })),
    prices: form.prices.map((p) => ({ account: p.account_id, service: p.service_id, dop: p.price_dop, usd: p.price_usd })),
    invoiceTypes: options(ECF_TYPES),
    deposits: options(DEPOSIT_ACCOUNTS),
    suppliers: suppliers.map(supplierCard),
    supplierKinds: options(SUPPLIER_KINDS),
    accounts: accounts.filter((a) => a.active).map((a) => ({ id: a.id, name: `${a.code} ${a.name}` })),
    expenseTypes: options(DGII_EXPENSE_TYPES),
    sources: options(SOURCE_ACCOUNTS),
    withholdings: WITHHOLDINGS.map((w) => ({ id: w.key, name: `${w.label}: ${w.isr * 100}% de ISR`, rate: w.isr, type: w.type })),
  };
});
