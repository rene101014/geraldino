import { Field } from "@/components/oficina/job-form";
import { Input } from "@/components/ui/input";
import type { FinanceClient } from "@/lib/finanzas/shared";

export function ClientFields({ client: c }: { client?: FinanceClient }) {
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="name" label="Nombre comercial"><Input id="name" name="name" defaultValue={c?.name} required /></Field>
        <Field id="legal_name" label="Razón social"><Input id="legal_name" name="legal_name" defaultValue={c?.legal_name ?? ""} /></Field>
        <Field id="rnc" label="RNC o cédula" hint="Con o sin guiones.">
          <Input id="rnc" name="rnc" defaultValue={c?.rnc ?? ""} />
        </Field>
        <Field id="credit_days" label="Días de crédito" hint="0 si paga al contado.">
          <Input id="credit_days" name="credit_days" type="number" min={0} max={365} defaultValue={c?.credit_days ?? 0} required />
        </Field>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="is_foreign" defaultChecked={c?.is_foreign} className="accent-primary" />
        Es del extranjero (usa pasaporte o identificación de su país)
      </label>
      <Field id="address" label="Dirección"><Input id="address" name="address" defaultValue={c?.address ?? ""} /></Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="phone" label="Teléfono"><Input id="phone" name="phone" type="tel" defaultValue={c?.phone ?? ""} /></Field>
        <Field id="email" label="Correo para facturas"><Input id="email" name="email" type="email" defaultValue={c?.email ?? ""} /></Field>
      </div>
      <h3 className="pt-2 font-medium">Responsable de la empresa</h3>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="manager_name" label="Nombre del responsable"><Input id="manager_name" name="manager_name" defaultValue={c?.manager_name ?? ""} /></Field>
        <Field id="manager_id" label="Cédula del responsable"><Input id="manager_id" name="manager_id" defaultValue={c?.manager_id ?? ""} /></Field>
        <Field id="manager_phone" label="Teléfono del responsable"><Input id="manager_phone" name="manager_phone" type="tel" defaultValue={c?.manager_phone ?? ""} /></Field>
        <Field id="manager_email" label="Correo del responsable"><Input id="manager_email" name="manager_email" type="email" defaultValue={c?.manager_email ?? ""} /></Field>
      </div>
    </>
  );
}
