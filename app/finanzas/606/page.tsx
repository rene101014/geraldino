import Link from "next/link";
import { Download } from "lucide-react";
import { markSent606, unmarkSent606 } from "@/app/finanzas/actions";
import { ActionButton } from "@/components/oficina/action-form";
import { Section } from "@/components/oficina/job-parts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatMoney } from "@/lib/data/crm";
import { unwrap } from "@/lib/data/fetch-or-throw";
import { load606 } from "@/lib/finanzas/load";
import { MONTH, formatDate } from "@/lib/finanzas/shared";
import { todayRD } from "@/lib/oficina/shared";
import { createClient } from "@/lib/supabase/server";

/** "2026-12" y 1 -> "2027-01" */
const shift = (month: string, by: number) => {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + by, 1)).toISOString().slice(0, 7);
};

export default async function Report606Page({ searchParams }: { searchParams: Promise<{ mes?: string | string[] }> }) {
  const { mes } = await searchParams;
  const now = todayRD().slice(0, 7);
  const month = typeof mes === "string" && MONTH.test(mes) ? mes : shift(now, -1);
  const db = await createClient();
  const [r, sentRes] = await Promise.all([
    load606(month),
    db.from("dgii_reports").select("*").eq("period", `${month}-01`).maybeSingle(),
  ]);
  const sent = sentRes.error ? unwrap(sentRes, "lo enviado") : sentRes.data;
  const over = month < now;
  const ready = r.rncOk && !r.problems.length;
  const changed = sent && sent.content !== r.content;

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="font-heading text-2xl font-semibold tracking-tight">Reporte 606</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Las compras del mes para la DGII. {over ? `Este se envía a más tardar el ${formatDate(`${shift(month, 1)}-15`)}.` : "Este mes no ha terminado: espera al cierre para enviarlo."}
        </p>
      </div>
      <form className="flex gap-2">
        <Input name="mes" type="month" aria-label="Mes" defaultValue={month} className="max-w-48" />
        <Button type="submit" variant="outline">Ver mes</Button>
      </form>

      {sent ? (
        <p role="status" className={changed ? "rounded-xl border border-destructive p-4 text-sm" : "text-sm"}>
          Enviado el {formatDate(new Date(sent.sent_at).toLocaleDateString("en-CA", { timeZone: "America/Santo_Domingo" }))}.
          {changed ? " Después cambiaron gastos o pagos de ese mes. Hay que mandar el archivo corregido (una rectificativa) y anotarlo otra vez." : ""}
        </p>
      ) : null}

      {!r.rncOk ? (
        <p role="alert" className="rounded-xl border border-destructive p-4 text-sm">
          Falta el RNC de la empresa. Ponlo en <Link href="/finanzas/empresa" className="underline">Nuestra empresa</Link>.
        </p>
      ) : null}
      {r.problems.length ? (
        <Section title="Por corregir antes de enviar">
          <ul className="space-y-2 text-sm">
            {r.problems.map((p) => (
              <li key={p.id + p.message}><Link href={`/finanzas/gastos/${p.id}`} className="underline">{p.supplier}</Link>: {p.message}</li>
            ))}
          </ul>
        </Section>
      ) : null}

      <section className="rounded-xl border border-border bg-card p-5">
        <dl className="space-y-2 text-sm">
          {([
            ["Comprobantes", String(r.count)],
            ["Comprado, sin impuestos", formatMoney(r.totals.billed, "DOP")],
            ["ITBIS que se descuenta", formatMoney(r.totals.creditable, "DOP")],
            ["ISR retenido", formatMoney(r.totals.isr, "DOP")],
            ["ITBIS retenido", formatMoney(r.totals.itbis, "DOP")],
          ]).map(([label, value]) => (
            <div key={label} className="flex justify-between gap-4"><dt className="text-muted-foreground">{label}</dt><dd className="tabular-nums">{value}</dd></div>
          ))}
        </dl>
        {r.repeated ? <p className="mt-3 text-sm text-muted-foreground">Incluye {r.repeated} de meses anteriores, porque la retención se hizo en este.</p> : null}
        {r.withoutNcf ? <p className="mt-3 text-sm text-muted-foreground">{r.withoutNcf === 1 ? "Queda fuera 1 gasto" : `Quedan fuera ${r.withoutNcf} gastos`} sin comprobante.</p> : null}
      </section>

      {!r.count ? (
        <p className="text-sm">No hay comprobantes este mes. No se manda archivo: en la Oficina Virtual se presenta en Declaraciones Juradas, Declaraciones en Cero.</p>
      ) : ready ? (
        <div className="space-y-3">
          <Button asChild><a href={`/finanzas/606/archivo?mes=${month}`} download><Download className="size-4" aria-hidden /> Descargar archivo</a></Button>
          <p className="text-sm text-muted-foreground">
            Pásalo primero por la Herramienta de Pre-validación de la DGII. Luego súbelo en la Oficina Virtual, en Enviar Archivos.
          </p>
        </div>
      ) : null}
      {over && ready && (!sent || changed) ? (
        <ActionButton key={`m${sent?.sent_at}`} action={markSent606.bind(null, month)} label="Ya lo envié" confirm="Sí, ya lo recibió la DGII" variant="outline" size="sm" />
      ) : null}
      {sent && !changed ? <ActionButton key="u" action={unmarkSent606.bind(null, month)} label="No se ha enviado" confirm="Sí, quitar la marca" variant="ghost" size="sm" /> : null}
    </div>
  );
}
