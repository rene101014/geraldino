import Link from "next/link";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatMoney } from "@/lib/data/crm";
import { unwrap } from "@/lib/data/fetch-or-throw";
import { formatDate, ecfLabel, invoiceState } from "@/lib/finanzas/shared";
import { createClient } from "@/lib/supabase/server";
import { todayRD } from "@/lib/oficina/shared";

const PAGE = 100;

export default async function InvoicesPage({ searchParams }: { searchParams: Promise<{ pagina?: string | string[] }> }) {
  const page = Math.max(1, Math.trunc(Number((await searchParams).pagina)) || 1);
  const db = await createClient();
  const rows = unwrap(
    await db.from("invoices").select("*").order("issue_date", { ascending: false }).order("created_at", { ascending: false }).range((page - 1) * PAGE, page * PAGE),
    "las facturas",
  ) ?? [];
  const invoices = rows.slice(0, PAGE);
  // Un borrador todavía no tiene copiado el nombre del cliente.
  const ids = [...new Set(invoices.filter((i) => !i.client_name && i.account_id).map((i) => i.account_id!))];
  const names = new Map(
    (ids.length ? (unwrap(await db.from("crm_accounts").select("id, name").in("id", ids), "los clientes") ?? []) : []).map((c) => [c.id, c.name]),
  );
  const today = todayRD();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-heading text-2xl font-semibold tracking-tight">Facturas</h1>
        <Button asChild><Link href="/finanzas/facturas/nueva"><Plus className="size-4" aria-hidden /> Nueva factura</Link></Button>
      </div>
      {invoices.length ? (
        <ul className="divide-y divide-border rounded-xl border border-border bg-card">
          {invoices.map((i) => {
            const state = invoiceState(i, today);
            return (
              <li key={i.id}>
                <Link href={`/finanzas/facturas/${i.id}`} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 p-4 hover:bg-muted">
                  <div>
                    <p className="font-medium">{i.client_name ?? names.get(i.account_id ?? "") ?? "Sin cliente"}</p>
                    <p className="text-sm text-muted-foreground">{[i.ncf ?? i.number, ecfLabel(i.ecf_type), formatDate(i.issue_date)].filter(Boolean).join(", ")}</p>
                  </div>
                  <div className="text-right">
                    <p className="font-medium tabular-nums">{formatMoney(i.ecf_type === "34" ? -i.total : i.total, i.currency)}</p>
                    <p className={state === "Vencida" ? "text-sm text-destructive" : "text-sm text-muted-foreground"}>{state}</p>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-muted-foreground">Todavía no hay facturas. Haz una nueva o sácala de una cotización.</p>
      )}
      <div className="flex gap-2">
        {page > 1 ? <Button asChild variant="outline" size="sm"><Link href={`?pagina=${page - 1}`}>Más recientes</Link></Button> : null}
        {rows.length > PAGE ? <Button asChild variant="outline" size="sm"><Link href={`?pagina=${page + 1}`}>Más antiguas</Link></Button> : null}
      </div>
    </div>
  );
}
