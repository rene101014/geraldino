import { Field, selectClass } from "@/components/oficina/job-form";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { SUPPLIER_KINDS, type LedgerAccount, type Supplier } from "@/lib/finanzas/shared";

export function SupplierFields({ supplier: s, accounts }: { supplier?: Supplier; accounts: LedgerAccount[] }) {
  return (
    <>
      <fieldset className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
        <legend className="mb-2 font-medium">Qué es</legend>
        {SUPPLIER_KINDS.map(([value, label]) => (
          <label key={value} className="flex items-center gap-2">
            <input type="radio" name="kind" value={value} defaultChecked={s?.kind === value} required className="accent-primary" /> {label}
          </label>
        ))}
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="name" label="Nombre o razón social"><Input id="name" name="name" defaultValue={s?.name} required /></Field>
        <Field id="tax_id" label="RNC o cédula" hint="Hace falta para usar sus comprobantes."><Input id="tax_id" name="tax_id" defaultValue={s?.tax_id ?? ""} /></Field>
        <Field id="phone" label="Teléfono"><Input id="phone" name="phone" type="tel" defaultValue={s?.phone ?? ""} /></Field>
        <Field id="email" label="Correo"><Input id="email" name="email" type="email" defaultValue={s?.email ?? ""} /></Field>
        <Field id="credit_days" label="Días que nos da para pagar"><Input id="credit_days" name="credit_days" type="number" min={0} max={365} defaultValue={s?.credit_days ?? 0} required /></Field>
        <Field id="ledger_account_id" label="Cuenta de siempre" hint="Se propone sola al registrarle un gasto.">
          <select id="ledger_account_id" name="ledger_account_id" defaultValue={s?.ledger_account_id ?? ""} className={selectClass}>
            <option value="">Ninguna</option>
            {accounts.filter((a) => a.active || a.id === s?.ledger_account_id).map((a) => <option key={a.id} value={a.id}>{a.code} {a.name}</option>)}
          </select>
        </Field>
      </div>
      <Field id="address" label="Dirección"><Input id="address" name="address" defaultValue={s?.address ?? ""} /></Field>
      <Field id="bank_info" label="Cuenta para pagarle"><Textarea id="bank_info" name="bank_info" rows={2} defaultValue={s?.bank_info ?? ""} /></Field>
      {s ? (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="active" defaultChecked={s.active} className="accent-primary" /> En uso
        </label>
      ) : null}
    </>
  );
}
