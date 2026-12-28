import { ecfLabel, expenseState, invoiceState, type Expense, type Invoice, type Supplier } from "@/lib/finanzas/shared";
import { todayRD } from "@/lib/oficina/shared";

// Lo que la app recibe de las finanzas.

export const invoiceCard = (i: Invoice, names: Map<string, string>) => ({
  id: i.id,
  number: i.ncf ?? i.number ?? "Borrador",
  client: i.client_name ?? names.get(i.account_id ?? "") ?? "Sin cliente",
  type: i.ecf_type === "34" ? "Nota de crédito" : ecfLabel(i.ecf_type),
  state: invoiceState(i, todayRD()),
  date: i.issue_date,
  dueDate: i.due_date,
  total: i.ecf_type === "34" ? -i.total : i.total,
  balance: i.balance,
  currency: i.currency,
});

export const expenseCard = (e: Expense) => ({
  id: e.id,
  number: e.number,
  supplier: e.supplier_name,
  description: e.description,
  ncf: e.ncf,
  state: expenseState(e, todayRD()),
  date: e.issue_date,
  dueDate: e.due_date,
  total: e.modifies_id ? -e.total : e.total,
  balance: e.balance,
  currency: e.currency,
});

export const supplierCard = (s: Supplier) => ({
  id: s.id,
  name: s.name,
  kind: s.kind,
  taxId: s.tax_id,
  phone: s.phone,
  email: s.email,
  address: s.address,
  bankInfo: s.bank_info,
  creditDays: s.credit_days,
  accountId: s.ledger_account_id,
  active: s.active,
});
