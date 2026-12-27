import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { saveClient, saveClientPrices } from "@/app/finanzas/actions";
import { ClientFields } from "@/components/finanzas/client-fields";
import { SaveForm } from "@/components/finanzas/save-form";
import { Section } from "@/components/oficina/job-parts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatMoney } from "@/lib/data/crm";
import { unwrap } from "@/lib/data/fetch-or-throw";
import { missingFiscalData } from "@/lib/finanzas/shared";
import { createClient } from "@/lib/supabase/server";

export default async function FinanceClientPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const db = await createClient();
  const [client, services, prices] = await Promise.all([
    db.from("crm_accounts").select("*").eq("id", id).maybeSingle(),
    db.from("billing_services").select("*").eq("active", true).order("name"),
    db.from("client_prices").select("*").eq("account_id", id),
  ]);
  const c = client.data;
  if (!c) notFound();
  const special = new Map((unwrap(prices, "los precios del cliente") ?? []).map((p) => [p.service_id, p]));
  const list = unwrap(services, "los servicios") ?? [];
  const missing = missingFiscalData(c);

  return (
    <div className="max-w-3xl space-y-6">
      <Link href="/finanzas/clientes" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" aria-hidden /> Clientes
      </Link>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
        <h1 className="font-heading text-2xl font-semibold tracking-tight">{c.name}</h1>
        {missing.length ? <p className="mt-1 text-sm text-muted-foreground">Para facturarle falta: {missing.join(", ")}.</p> : null}
        </div>
        <Button asChild variant="outline"><Link href={`/finanzas/facturas/nueva?cliente=${c.id}`}>Hacer factura</Link></Button>
      </div>
      <Section title="Datos para facturar">
        <SaveForm key={c.updated_at} action={saveClient.bind(null, c.id)} submit="Guardar datos">
          <ClientFields client={c} />
        </SaveForm>
      </Section>
      <Section title="Precios especiales">
        {list.length ? (
          <SaveForm key={JSON.stringify([...special.values()])} action={saveClientPrices.bind(null, c.id)} submit="Guardar precios">
            <p className="text-sm text-muted-foreground">Llena solo los que sean distintos al precio estándar.</p>
            <ul className="divide-y divide-border">
              {list.map((s) => (
                <li key={s.id} className="grid items-center gap-3 py-3 sm:grid-cols-[1fr_9rem_9rem]">
                  <input type="hidden" name="service_id" value={s.id} />
                  <p className="text-sm font-medium">{s.name}</p>
                  <Input
                    name={`dop:${s.id}`}
                    aria-label={`${s.name}, precio en pesos`}
                    inputMode="decimal"
                    placeholder={s.price_dop === null ? "RD$" : formatMoney(s.price_dop, "DOP")}
                    defaultValue={special.get(s.id)?.price_dop ?? ""}
                  />
                  <Input
                    name={`usd:${s.id}`}
                    aria-label={`${s.name}, precio en dólares`}
                    inputMode="decimal"
                    placeholder={s.price_usd === null ? "US$" : formatMoney(s.price_usd, "USD")}
                    defaultValue={special.get(s.id)?.price_usd ?? ""}
                  />
                </li>
              ))}
            </ul>
          </SaveForm>
        ) : (
          <p className="text-sm text-muted-foreground">
            Primero agrega los servicios en <Link href="/finanzas/servicios" className="underline">Servicios y precios</Link>.
          </p>
        )}
      </Section>
    </div>
  );
}
