import { saveService } from "@/app/finanzas/actions";
import { SaveForm } from "@/components/finanzas/save-form";
import { ServiceFields } from "@/components/finanzas/service-fields";
import { Section } from "@/components/oficina/job-parts";
import { formatMoney } from "@/lib/data/crm";
import { unwrap } from "@/lib/data/fetch-or-throw";
import { createClient } from "@/lib/supabase/server";

export default async function FinanceServicesPage() {
  const db = await createClient();
  const [servicesRes, accountsRes] = await Promise.all([
    db.from("billing_services").select("*").order("active", { ascending: false }).order("name"),
    db.from("ledger_accounts").select("*").like("code", "4%").order("code"),
  ]);
  const services = unwrap(servicesRes, "los servicios") ?? [];
  const accounts = unwrap(accountsRes, "las cuentas") ?? [];

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="font-heading text-2xl font-semibold tracking-tight">Servicios y precios</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Precios sin ITBIS. El precio especial de un cliente se pone en su ficha.
        </p>
      </div>
      {services.length ? (
        <ul className="divide-y divide-border rounded-xl border border-border bg-card">
          {services.map((s) => {
            const prices = [s.price_dop === null ? null : formatMoney(s.price_dop, "DOP"), s.price_usd === null ? null : formatMoney(s.price_usd, "USD")].filter(Boolean);
            return (
              <li key={s.id}>
                <details>
                  <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-x-4 gap-y-1 p-4 hover:bg-muted">
                    <span className="font-medium">{s.name}{s.active ? "" : " (sin uso)"}</span>
                    <span className="text-sm text-muted-foreground">
                      {prices.join(" o ") || "Precio por factura"}{s.taxable ? " + ITBIS" : ", exento"}
                    </span>
                  </summary>
                  <div className="border-t border-border p-4">
                    <SaveForm key={s.updated_at} action={saveService.bind(null, s.id)} submit="Guardar servicio">
                      <ServiceFields service={s} accounts={accounts} />
                    </SaveForm>
                  </div>
                </details>
              </li>
            );
          })}
        </ul>
      ) : null}
      <Section title="Agregar un servicio">
        <SaveForm action={saveService.bind(null, null)} submit="Agregar servicio" resetOnSave>
          <ServiceFields accounts={accounts} />
        </SaveForm>
      </Section>
    </div>
  );
}
