import { payExpense, voidExpense, voidExpensePayment } from "@/app/finanzas/actions";
import { cents } from "@/lib/finanzas/shared";
import type { ExpensePaymentDraft } from "@/lib/finanzas/validation";
import { financeRoute, one, result, rows } from "@/lib/movil/admin";
import { expenseCard } from "@/lib/movil/finanzas";
import { fail } from "@/lib/oficina/movil";

export const GET = financeRoute(async ({ db, id }) => {
  const e = await one(db.from("expenses").select("*").eq("id", id).maybeSingle());
  const [supplier, account, payments, credits] = await Promise.all([
    one(db.from("suppliers").select("kind, bank_info").eq("id", e.supplier_id).maybeSingle()),
    one(db.from("ledger_accounts").select("code, name").eq("id", e.ledger_account_id).maybeSingle()),
    rows(db.from("expense_payments").select("*").eq("expense_id", id).order("created_at")),
    rows(db.from("expenses").select("*").eq("modifies_id", id).is("voided_at", null)),
  ]);
  const live = payments.filter((p) => !p.voided_at);
  return {
    ...expenseCard(e),
    taxId: e.supplier_tax_id,
    account: `${account.code} ${account.name}`,
    bankInfo: supplier.bank_info,
    net: cents(e.services_amount + e.goods_amount),
    tax: e.tax_amount,
    otherCharges: cents(e.selective_tax + e.other_taxes + e.tip),
    rate: e.currency === "USD" ? String(e.exchange_rate) : "",
    // Lo que falta por retener. Si ya se retuvo en un abono, no se propone otra vez.
    withholds: supplier.kind === "persona" && !live.some((p) => p.withheld_isr || p.withheld_itbis),
    netLeft: cents(e.services_amount + e.goods_amount - credits.reduce((s, c) => s + c.services_amount + c.goods_amount, 0)),
    taxLeft: cents(e.tax_amount - credits.reduce((s, c) => s + c.tax_amount, 0)),
    canVoid: !e.voided_at && !live.length && !credits.length,
    payments: payments.map((p) => ({
      id: p.id, date: p.paid_on, amount: p.amount, withheld: cents(p.withheld_isr + p.withheld_itbis), reference: p.reference, voided: !!p.voided_at,
    })),
  };
});

export const POST = financeRoute(async ({ db, id, body }) => {
  switch (body.action) {
    case "pagar":
      return result(await payExpense(id, body.payment as ExpensePaymentDraft));
    case "anular_pago": {
      // El pago tiene que ser de este gasto.
      const p = await one(db.from("expense_payments").select("id").eq("id", String(body.payment_id)).eq("expense_id", id).maybeSingle());
      return result(await voidExpensePayment(p.id));
    }
    case "anular":
      return result(await voidExpense(id));
  }
  return fail("Datos inválidos.", 400);
});
