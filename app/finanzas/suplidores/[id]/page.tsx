import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { saveSupplier } from "@/app/finanzas/actions";
import { SaveForm } from "@/components/finanzas/save-form";
import { SupplierFields } from "@/components/finanzas/supplier-fields";
import { Button } from "@/components/ui/button";
import { expenseAccounts } from "@/lib/finanzas/load";
import { createClient } from "@/lib/supabase/server";

export default async function SupplierPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const db = await createClient();
  const { data: s } = await db.from("suppliers").select("*").eq("id", id).maybeSingle();
  if (!s) notFound();
  return (
    <div className="max-w-3xl space-y-6">
      <Link href="/finanzas/suplidores" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" aria-hidden /> Suplidores
      </Link>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-heading text-2xl font-semibold tracking-tight">{s.name}</h1>
        <Button asChild variant="outline"><Link href={`/finanzas/gastos/nuevo?suplidor=${s.id}`}>Registrar gasto</Link></Button>
      </div>
      <SaveForm key={s.updated_at} action={saveSupplier.bind(null, s.id)} submit="Guardar suplidor">
        <SupplierFields supplier={s} accounts={await expenseAccounts()} />
      </SaveForm>
    </div>
  );
}
