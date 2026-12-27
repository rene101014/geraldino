import { saveCompany } from "@/app/finanzas/actions";
import { SaveForm } from "@/components/finanzas/save-form";
import { Field } from "@/components/oficina/job-form";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { createClient } from "@/lib/supabase/server";

export default async function CompanyPage() {
  const db = await createClient();
  const { data: c } = await db.from("company_settings").select("*").eq("id", true).maybeSingle();
  if (!c) throw new Error("No se pudieron leer los datos de la empresa");
  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="font-heading text-2xl font-semibold tracking-tight">Nuestra empresa</h1>
        <p className="mt-1 text-sm text-muted-foreground">Esto sale en todas las facturas, también en las que ya se emitieron.</p>
      </div>
      <SaveForm key={c.updated_at} action={saveCompany} submit="Guardar datos">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="legal_name" label="Razón social"><Input id="legal_name" name="legal_name" defaultValue={c.legal_name} /></Field>
          <Field id="rnc" label="RNC" hint="Déjalo vacío hasta que salga."><Input id="rnc" name="rnc" defaultValue={c.rnc} /></Field>
          <Field id="phone" label="Teléfono"><Input id="phone" name="phone" type="tel" defaultValue={c.phone} /></Field>
          <Field id="email" label="Correo"><Input id="email" name="email" type="email" defaultValue={c.email} /></Field>
        </div>
        <Field id="address" label="Dirección"><Input id="address" name="address" defaultValue={c.address} /></Field>
        <Field id="payment_info" label="Cómo pagar" hint="Banco, tipo y número de cuenta, a nombre de quién.">
          <Textarea id="payment_info" name="payment_info" rows={4} defaultValue={c.payment_info} />
        </Field>
      </SaveForm>
    </div>
  );
}
