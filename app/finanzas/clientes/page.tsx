import Link from "next/link";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { unwrap } from "@/lib/data/fetch-or-throw";
import { digits, missingFiscalData } from "@/lib/finanzas/shared";
import { createClient } from "@/lib/supabase/server";

const plain = (v: string) => v.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export default async function FinanceClientsPage({ searchParams }: { searchParams: Promise<{ q?: string | string[] }> }) {
  const { q } = await searchParams;
  const query = typeof q === "string" ? q.trim() : "";
  const db = await createClient();
  const all = unwrap(await db.from("crm_accounts").select("*").order("name"), "los clientes") ?? [];
  const clients = all.filter(
    (c) =>
      plain(`${c.name} ${c.legal_name ?? ""}`).includes(plain(query)) ||
      (/\d/.test(query) && digits(c.rnc ?? "").includes(digits(query))),
  );
  const incomplete = all.filter((c) => missingFiscalData(c).length).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-heading text-2xl font-semibold tracking-tight">Clientes</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {all.length === 0
              ? "Todavía no hay clientes."
              : incomplete
                ? `A ${incomplete} de ${all.length} les faltan datos para facturarles.`
                : "Todos tienen los datos para facturarles."}
          </p>
        </div>
        <Button asChild><Link href="/finanzas/clientes/nuevo"><Plus className="size-4" aria-hidden /> Nuevo cliente</Link></Button>
      </div>
      <form className="flex gap-2">
        <Input name="q" type="search" aria-label="Buscar cliente" placeholder="Nombre, razón social o RNC" defaultValue={query} className="max-w-sm" />
        <Button type="submit" variant="outline">Buscar</Button>
      </form>
      {clients.length ? (
        <ul className="divide-y divide-border rounded-xl border border-border bg-card">
          {clients.map((c) => {
            const missing = missingFiscalData(c);
            return (
              <li key={c.id}>
                <Link href={`/finanzas/clientes/${c.id}`} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 p-4 hover:bg-muted">
                  <div className="min-w-0">
                    <p className="font-medium">{c.name}</p>
                    <p className="text-sm text-muted-foreground">{[c.legal_name, c.rnc].filter(Boolean).join(", ")}</p>
                  </div>
                  <p className="text-sm text-muted-foreground">{missing.length ? `Falta: ${missing.join(", ")}` : "Completo"}</p>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : query ? (
        <p className="text-muted-foreground">No hay clientes que coincidan con «{query}».</p>
      ) : null}
    </div>
  );
}
