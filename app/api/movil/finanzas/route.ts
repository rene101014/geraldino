import { financeRoute, rows } from "@/lib/movil/admin";
import { todayRD } from "@/lib/oficina/shared";

type Open = { currency: string; balance: number; due_date: string | null };

// Cuánto se debe y cuánto está vencido, por moneda.
function totals(list: Open[]) {
  const today = todayRD();
  const sum = (l: Open[]) => Math.round(l.reduce((s, i) => s + i.balance * 100, 0)) / 100;
  return ["DOP", "USD"].flatMap((currency) => {
    const open = list.filter((i) => i.currency === currency);
    return open.length ? [{ currency, total: sum(open), overdue: sum(open.filter((i) => !!i.due_date && i.due_date < today)) }] : [];
  });
}

export const GET = financeRoute(async ({ db }) => {
  const [invoices, expenses] = await Promise.all([
    rows(db.from("invoices").select("currency, balance, due_date").eq("status", "emitida").gt("balance", 0)),
    rows(db.from("expenses").select("currency, balance, due_date").gt("balance", 0)),
  ]);
  return { receivable: totals(invoices), payable: totals(expenses) };
});
