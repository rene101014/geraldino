import { addExpense } from "@/app/finanzas/actions";
import type { ExpenseDraft, ExpensePaymentDraft } from "@/lib/finanzas/validation";
import { financeRoute, result, rows } from "@/lib/movil/admin";
import { expenseCard } from "@/lib/movil/finanzas";

export const GET = financeRoute(async ({ db }) => ({
  expenses: (
    await rows(db.from("expenses").select("*").order("issue_date", { ascending: false }).order("created_at", { ascending: false }).limit(300))
  ).map(expenseCard),
}));

// La acción revisa cada campo: aquí llega lo que mande la app.
export const POST = financeRoute(async ({ body }) =>
  result(await addExpense(body.draft as ExpenseDraft, (body.payment ?? null) as ExpensePaymentDraft | null)),
);
