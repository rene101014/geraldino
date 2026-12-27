import { ExpenseForm } from "@/components/finanzas/expense-form";
import { unwrap } from "@/lib/data/fetch-or-throw";
import { expenseAccounts } from "@/lib/finanzas/load";
import type { ExpenseDraft } from "@/lib/finanzas/validation";
import { todayRD } from "@/lib/oficina/shared";
import { createClient } from "@/lib/supabase/server";

type Query = { suplidor?: string | string[]; copiar?: string | string[] };

export default async function NewExpensePage({ searchParams }: { searchParams: Promise<Query> }) {
  const { suplidor, copiar } = await searchParams;
  const db = await createClient();
  const [suppliersRes, accounts, copyRes] = await Promise.all([
    db.from("suppliers").select("*").eq("active", true).order("name"),
    expenseAccounts(),
    typeof copiar === "string" ? db.from("expenses").select("*").eq("id", copiar).is("modifies_id", null).maybeSingle() : null,
  ]);
  const suppliers = unwrap(suppliersRes, "los suplidores") ?? [];
  const copy = copyRes?.data;
  const supplier = suppliers.find((s) => s.id === (copy?.supplier_id ?? suplidor));
  const amount = (n?: number) => (n ? String(n) : "");
  const initial: ExpenseDraft = {
    supplier_id: supplier?.id ?? "",
    description: copy?.description ?? "",
    // Solo vuelve a servir el comprobante de un gasto anulado.
    ncf: copy?.voided_at ? (copy.ncf ?? "") : "",
    dgii_type: (copy?.dgii_type ?? "09") as ExpenseDraft["dgii_type"],
    ledger_account_id: copy?.ledger_account_id ?? supplier?.ledger_account_id ?? "",
    issue_date: copy?.voided_at ? copy.issue_date : todayRD(),
    credit_days: supplier?.credit_days ?? 0,
    currency: copy?.currency === "USD" ? "USD" : "DOP",
    exchange_rate: copy?.voided_at && copy.currency === "USD" ? String(copy.exchange_rate) : "",
    services_amount: amount(copy?.services_amount),
    goods_amount: amount(copy?.goods_amount),
    tax_amount: amount(copy?.tax_amount),
    tax_creditable: !!copy?.voided_at && copy.tax_creditable,
    selective_tax: amount(copy?.selective_tax),
    other_taxes: amount(copy?.other_taxes),
    tip: amount(copy?.tip),
  };
  return (
    <div className="max-w-3xl space-y-6">
      <h1 className="font-heading text-2xl font-semibold tracking-tight">Registrar gasto</h1>
      <ExpenseForm initial={initial} suppliers={suppliers} accounts={accounts} today={todayRD()} />
    </div>
  );
}
