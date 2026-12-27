import { Field, selectClass } from "@/components/oficina/job-form";
import { Input } from "@/components/ui/input";
import type { BillingService, LedgerAccount } from "@/lib/finanzas/shared";

export function ServiceFields({ service: s, accounts }: { service?: BillingService; accounts: LedgerAccount[] }) {
  const id = (name: string) => `${name}-${s?.id ?? "nuevo"}`;
  // La cuenta que ya tenga se ofrece aunque la hayan desactivado.
  const options = accounts.filter((a) => a.active || a.id === s?.ledger_account_id);
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id={id("name")} label="Servicio"><Input id={id("name")} name="name" defaultValue={s?.name} required /></Field>
        <Field id={id("cuenta")} label="Cuenta de ingreso">
          <select id={id("cuenta")} name="ledger_account_id" defaultValue={s?.ledger_account_id ?? ""} required className={selectClass}>
            <option value="" disabled>Elige una</option>
            {options.map((a) => <option key={a.id} value={a.id}>{a.code} {a.name}</option>)}
          </select>
        </Field>
        <Field id={id("dop")} label="Precio en pesos" hint="Vacío si se decide en cada factura.">
          <Input id={id("dop")} name="price_dop" inputMode="decimal" defaultValue={s?.price_dop ?? ""} />
        </Field>
        <Field id={id("usd")} label="Precio en dólares">
          <Input id={id("usd")} name="price_usd" inputMode="decimal" defaultValue={s?.price_usd ?? ""} />
        </Field>
      </div>
      <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
        <label className="flex items-center gap-2">
          <input type="checkbox" name="taxable" defaultChecked={s?.taxable ?? true} className="accent-primary" /> Lleva ITBIS
        </label>
        {s ? (
          <label className="flex items-center gap-2">
            <input type="checkbox" name="active" defaultChecked={s.active} className="accent-primary" /> En uso
          </label>
        ) : null}
      </div>
    </>
  );
}
