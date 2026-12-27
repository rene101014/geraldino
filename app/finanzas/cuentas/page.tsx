import { addLedgerAccount, saveLedgerAccount } from "@/app/finanzas/actions";
import { SaveForm } from "@/components/finanzas/save-form";
import { Field } from "@/components/oficina/job-form";
import { Section } from "@/components/oficina/job-parts";
import { Input } from "@/components/ui/input";
import { unwrap } from "@/lib/data/fetch-or-throw";
import { LEDGER_GROUPS } from "@/lib/finanzas/shared";
import { createClient } from "@/lib/supabase/server";

export default async function LedgerPage() {
  const db = await createClient();
  const accounts = unwrap(await db.from("ledger_accounts").select("*").order("code"), "las cuentas") ?? [];

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="font-heading text-2xl font-semibold tracking-tight">Cuentas contables</h1>
        <p className="mt-1 text-sm text-muted-foreground">Toca una cuenta para cambiarle el nombre o dejar de usarla.</p>
      </div>
      {LEDGER_GROUPS.map(([digit, label]) => (
        <section key={digit} className="space-y-2">
          <h2 className="font-medium">{digit}. {label}</h2>
          <ul className="divide-y divide-border rounded-xl border border-border bg-card">
            {accounts.filter((a) => a.code.startsWith(digit)).map((a) => (
              <li key={a.id}>
                <details>
                  <summary className="flex cursor-pointer gap-4 px-4 py-2.5 text-sm hover:bg-muted">
                    <span className="w-16 shrink-0 tabular-nums text-muted-foreground">{a.code}</span>
                    <span>{a.name}{a.active ? "" : " (sin uso)"}</span>
                  </summary>
                  <div className="border-t border-border p-4">
                    <SaveForm key={a.updated_at} action={saveLedgerAccount.bind(null, a.id)} submit="Guardar cuenta">
                      <Field id={`name-${a.id}`} label="Nombre"><Input id={`name-${a.id}`} name="name" defaultValue={a.name} required /></Field>
                      <label className="flex items-center gap-2 text-sm">
                        <input type="checkbox" name="active" defaultChecked={a.active} className="accent-primary" /> En uso
                      </label>
                    </SaveForm>
                  </div>
                </details>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <Section title="Agregar una cuenta">
        <SaveForm action={addLedgerAccount} submit="Agregar cuenta" resetOnSave>
          <div className="grid gap-4 sm:grid-cols-[10rem_1fr]">
            <Field id="code" label="Código" hint="El primer número es el grupo."><Input id="code" name="code" inputMode="numeric" required /></Field>
            <Field id="name" label="Nombre"><Input id="name" name="name" required /></Field>
          </div>
        </SaveForm>
      </Section>
    </div>
  );
}
