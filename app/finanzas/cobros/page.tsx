import Link from "next/link";
import { formatMoney } from "@/lib/data/crm";
import { unwrap } from "@/lib/data/fetch-or-throw";
import { formatDate, isOverdue, type Invoice } from "@/lib/finanzas/shared";
import { todayRD } from "@/lib/oficina/shared";
import { createClient } from "@/lib/supabase/server";

const sums = (list: Invoice[]) =>
  (["DOP", "USD"] as const)
    .map((c) => [c, list.filter((i) => i.currency === c).reduce((s, i) => s + i.balance, 0)] as const)
    .filter(([, n]) => n > 0)
    .map(([c, n]) => formatMoney(n, c))
    .join(" y ");

export default async function ReceivablesPage() {
  const db = await createClient();
  const open = unwrap(
    await db.from("invoices").select("*").eq("status", "emitida").gt("balance", 0).order("due_date").limit(1000),
    "lo que falta por cobrar",
  ) ?? [];
  const today = todayRD();
  const overdue = open.filter((i) => isOverdue(i, today));
  const clients = new Map<string, Invoice[]>();
  for (const i of open) {
    const key = i.account_id ?? i.client_name ?? "";
    clients.set(key, [...(clients.get(key) ?? []), i]);
  }

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="font-heading text-2xl font-semibold tracking-tight">Por cobrar</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {open.length ? `Te deben ${sums(open)}.${overdue.length ? ` Vencido: ${sums(overdue)}.` : ""}` : "Nadie debe nada."}
        </p>
      </div>
      {[...clients.entries()].map(([key, list]) => (
        <section key={key} className="rounded-xl border border-border bg-card">
          <div className="flex flex-wrap justify-between gap-2 border-b border-border p-4">
            <h2 className="font-medium">{list[0].client_name}</h2>
            <p className="font-medium tabular-nums">{sums(list)}</p>
          </div>
          <ul className="divide-y divide-border text-sm">
            {list.map((i) => (
              <li key={i.id}>
                <Link href={`/finanzas/facturas/${i.id}`} className="flex flex-wrap justify-between gap-x-4 px-4 py-3 hover:bg-muted">
                  <span>{i.ncf ?? i.number}</span>
                  <span className={isOverdue(i, today) ? "text-destructive" : "text-muted-foreground"}>{isOverdue(i, today) ? "Venció" : "Vence"} el {formatDate(i.due_date!)}</span>
                  <span className="tabular-nums">{formatMoney(i.balance, i.currency)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
