import Link from "next/link";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { unwrap } from "@/lib/data/fetch-or-throw";
import { SUPPLIER_KINDS } from "@/lib/finanzas/shared";
import { createClient } from "@/lib/supabase/server";

export default async function SuppliersPage() {
  const db = await createClient();
  const suppliers = unwrap(await db.from("suppliers").select("*").order("active", { ascending: false }).order("name"), "los suplidores") ?? [];
  const kinds = new Map<string, string>(SUPPLIER_KINDS);
  return (
    <div className="max-w-3xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-heading text-2xl font-semibold tracking-tight">Suplidores</h1>
        <Button asChild><Link href="/finanzas/suplidores/nuevo"><Plus className="size-4" aria-hidden /> Nuevo suplidor</Link></Button>
      </div>
      {suppliers.length ? (
        <ul className="divide-y divide-border rounded-xl border border-border bg-card">
          {suppliers.map((s) => (
            <li key={s.id}>
              <Link href={`/finanzas/suplidores/${s.id}`} className="flex flex-wrap justify-between gap-x-4 gap-y-1 p-4 hover:bg-muted">
                <span className="font-medium">{s.name}{s.active ? "" : " (sin uso)"}</span>
                <span className="text-sm text-muted-foreground">{[kinds.get(s.kind), s.tax_id].filter(Boolean).join(", ")}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-muted-foreground">Agrega aquí a quienes les compras o les pagas: tiendas, camarógrafos, editores, la luz.</p>
      )}
    </div>
  );
}
