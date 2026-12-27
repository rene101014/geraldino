import Link from "next/link";
import { Button } from "@/components/ui/button";
import { formatMoney } from "@/lib/data/crm";
import { unwrap } from "@/lib/data/fetch-or-throw";
import { QUOTE_STATUS_LABELS } from "@/lib/data/quotes";
import { createClient } from "@/lib/supabase/server";

export default async function FinanceQuotesPage() {
  const db = await createClient();
  const quotes = unwrap(
    await db.from("crm_quotes").select("*").neq("status", "borrador").order("created_at", { ascending: false }).limit(200),
    "las cotizaciones",
  ) ?? [];
  const items = quotes.length
    ? unwrap(await db.from("crm_quote_items").select("*").in("quote_id", quotes.map((q) => q.id)).order("order_index"), "las líneas") ?? []
    : [];
  const invoices = quotes.length
    ? unwrap(await db.from("invoices").select("id, number, quote_id").in("quote_id", quotes.map((q) => q.id)).order("created_at"), "las facturas") ?? []
    : [];

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="font-heading text-2xl font-semibold tracking-tight">Cotizaciones</h1>
        <p className="mt-1 text-sm text-muted-foreground">Las que ya se le enviaron al cliente. Las prepara René.</p>
      </div>
      {quotes.length ? (
        <ul className="divide-y divide-border rounded-xl border border-border bg-card">
          {quotes.map((q) => (
            <li key={q.id}>
              <details>
                <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-x-4 gap-y-1 p-4 hover:bg-muted">
                  <span>
                    <span className="block font-medium">{q.client_name ?? "Sin cliente"}: {q.title}</span>
                    <span className="text-sm text-muted-foreground">{q.quote_number}, {(QUOTE_STATUS_LABELS[q.status] ?? q.status).toLowerCase()}</span>
                  </span>
                  <span className="font-medium tabular-nums">{formatMoney(q.total, q.currency)}</span>
                </summary>
                <dl className="space-y-1.5 border-t border-border p-4 text-sm">
                  {items.filter((i) => i.quote_id === q.id).map((i) => (
                    <Row key={i.id} label={`${i.quantity} × ${i.description}`} value={formatMoney(i.line_total, q.currency)} />
                  ))}
                  {q.discount ? <Row label="Descuento" value={formatMoney(-q.discount, q.currency)} /> : null}
                  {q.tax_enabled ? <Row label={`ITBIS (${q.tax_rate}%)`} value={formatMoney(q.tax_amount, q.currency)} /> : null}
                </dl>
                <div className="flex flex-wrap items-center gap-3 px-4 pb-4 text-sm">
                  {invoices.filter((i) => i.quote_id === q.id).map((i) => (
                    <Link key={i.id} href={`/finanzas/facturas/${i.id}`} className="underline">{i.number ?? "Borrador de factura"}</Link>
                  ))}
                  <Button asChild size="sm" variant={invoices.some((i) => i.quote_id === q.id) ? "outline" : "default"}>
                    <Link href={`/finanzas/facturas/nueva?cotizacion=${q.id}`}>{invoices.some((i) => i.quote_id === q.id) ? "Facturar otra parte" : "Facturar"}</Link>
                  </Button>
                </div>
              </details>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-muted-foreground">Todavía no hay cotizaciones enviadas.</p>
      )}
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4">
      <dt>{label}</dt>
      <dd className="shrink-0 tabular-nums">{value}</dd>
    </div>
  );
}
