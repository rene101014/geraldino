import Link from "next/link";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatMoney } from "@/lib/data/crm";
import { unwrap } from "@/lib/data/fetch-or-throw";
import { expenseState, formatDate } from "@/lib/finanzas/shared";
import { todayRD } from "@/lib/oficina/shared";
import { createClient } from "@/lib/supabase/server";

const PAGE = 100;

export default async function ExpensesPage({ searchParams }: { searchParams: Promise<{ pagina?: string | string[] }> }) {
  const page = Math.max(1, Math.trunc(Number((await searchParams).pagina)) || 1);
  const db = await createClient();
  const rows = unwrap(
    await db.from("expenses").select("*").order("issue_date", { ascending: false }).order("created_at", { ascending: false }).range((page - 1) * PAGE, page * PAGE),
    "los gastos",
  ) ?? [];
  const today = todayRD();
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-heading text-2xl font-semibold tracking-tight">Gastos</h1>
        <Button asChild><Link href="/finanzas/gastos/nuevo"><Plus className="size-4" aria-hidden /> Registrar gasto</Link></Button>
      </div>
      {rows.length ? (
        <ul className="divide-y divide-border rounded-xl border border-border bg-card">
          {rows.slice(0, PAGE).map((e) => {
            const state = expenseState(e, today);
            return (
              <li key={e.id}>
                <Link href={`/finanzas/gastos/${e.id}`} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 p-4 hover:bg-muted">
                  <div className={e.voided_at ? "text-muted-foreground line-through" : ""}>
                    <p className="font-medium">{e.supplier_name}: {e.description}</p>
                    <p className="text-sm text-muted-foreground">{[e.ncf ?? "Sin comprobante", formatDate(e.issue_date)].join(", ")}</p>
                  </div>
                  <div className="text-right">
                    <p className="font-medium tabular-nums">{formatMoney(e.modifies_id ? -e.total : e.total, e.currency)}</p>
                    <p className={state === "Vencido" ? "text-sm text-destructive" : "text-sm text-muted-foreground"}>{state}</p>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-muted-foreground">Todavía no hay gastos registrados.</p>
      )}
      <div className="flex gap-2">
        {page > 1 ? <Button asChild variant="outline" size="sm"><Link href={`?pagina=${page - 1}`}>Más recientes</Link></Button> : null}
        {rows.length > PAGE ? <Button asChild variant="outline" size="sm"><Link href={`?pagina=${page + 1}`}>Más antiguos</Link></Button> : null}
      </div>
    </div>
  );
}
