import Link from "next/link";
import { formatMoney } from "@/lib/data/crm";
import { formatDate } from "@/lib/finanzas/shared";

export type Owed = { id: string; who: string; name: string; label: string; due: string; balance: number; currency: string };

const sums = (list: Owed[]) =>
  (["DOP", "USD"] as const)
    .map((c) => [c, list.filter((i) => i.currency === c).reduce((s, i) => s + i.balance, 0)] as const)
    .filter(([, n]) => n > 0)
    .map(([c, n]) => formatMoney(n, c))
    .join(" y ");

/** Lo que falta por cobrar o por pagar, agrupado por cliente o suplidor. */
export function OwedList({ title, intro, empty, href, items, today }: {
  title: string;
  /** "Te deben" o "Debemos" */
  intro: string;
  empty: string;
  href: string;
  items: Owed[];
  today: string;
}) {
  const overdue = items.filter((i) => i.due < today);
  const groups = new Map<string, Owed[]>();
  for (const i of items) groups.set(i.who, [...(groups.get(i.who) ?? []), i]);
  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="font-heading text-2xl font-semibold tracking-tight">{title}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {items.length ? `${intro} ${sums(items)}.${overdue.length ? ` Vencido: ${sums(overdue)}.` : ""}` : empty}
        </p>
      </div>
      {[...groups.entries()].map(([who, list]) => (
        <section key={who} className="rounded-xl border border-border bg-card">
          <div className="flex flex-wrap justify-between gap-2 border-b border-border p-4">
            <h2 className="font-medium">{list[0].name}</h2>
            <p className="font-medium tabular-nums">{sums(list)}</p>
          </div>
          <ul className="divide-y divide-border text-sm">
            {list.map((i) => (
              <li key={i.id}>
                <Link href={`${href}/${i.id}`} className="flex flex-wrap justify-between gap-x-4 px-4 py-3 hover:bg-muted">
                  <span>{i.label}</span>
                  <span className={i.due < today ? "text-destructive" : "text-muted-foreground"}>{i.due < today ? "Venció" : "Vence"} el {formatDate(i.due)}</span>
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
