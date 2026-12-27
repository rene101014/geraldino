import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { addPayment, creditInvoice, setNcf, voidPayment } from "@/app/finanzas/actions";
import { InvoiceForm } from "@/components/finanzas/invoice-form";
import { InvoicePaper } from "@/components/finanzas/invoice-paper";
import { SaveForm } from "@/components/finanzas/save-form";
import { ShareInvoice } from "@/components/finanzas/share-invoice";
import { ActionButton } from "@/components/oficina/action-form";
import { Field, selectClass } from "@/components/oficina/job-form";
import { Section } from "@/components/oficina/job-parts";
import { Input } from "@/components/ui/input";
import { formatMoney } from "@/lib/data/crm";
import { unwrap } from "@/lib/data/fetch-or-throw";
import { invoiceFormData } from "@/lib/finanzas/load";
import { formatDate, DEPOSIT_ACCOUNTS, invoiceState } from "@/lib/finanzas/shared";
import type { Draft } from "@/lib/finanzas/validation";
import { todayRD } from "@/lib/oficina/shared";
import { createClient } from "@/lib/supabase/server";

export default async function InvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const db = await createClient();
  const { data: i } = await db.from("invoices").select("*").eq("id", id).maybeSingle();
  if (!i) notFound();
  const lines = unwrap(await db.from("invoice_lines").select("*").eq("invoice_id", id).order("position"), "las líneas") ?? [];
  const back = (
    <Link href="/finanzas/facturas" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
      <ArrowLeft className="size-4" aria-hidden /> Facturas
    </Link>
  );

  if (i.status === "borrador") {
    const initial: Draft = {
      account_id: i.account_id ?? "",
      quote_id: i.quote_id,
      ecf_type: i.ecf_type as Draft["ecf_type"],
      currency: i.currency as Draft["currency"],
      exchange_rate: i.currency === "USD" ? String(i.exchange_rate) : "",
      issue_date: i.issue_date,
      credit_days: i.credit_days,
      discount: i.discount ? String(i.discount) : "",
      notes: i.notes ?? "",
      lines: lines.map((l) => ({
        service_id: l.service_id ?? "",
        description: l.description,
        quantity: String(l.quantity),
        unit_price: String(l.unit_price),
        taxable: l.taxable,
      })),
    };
    return (
      <div className="max-w-3xl space-y-6">
        {back}
        <h1 className="font-heading text-2xl font-semibold tracking-tight">Borrador de factura</h1>
        <InvoiceForm key={i.updated_at} id={i.id} initial={initial} data={await invoiceFormData()} />
      </div>
    );
  }

  const [companyRes, paymentsRes, creditsRes, original] = await Promise.all([
    db.from("company_settings").select("*").eq("id", true).maybeSingle(),
    db.from("invoice_payments").select("*").eq("invoice_id", id).order("created_at"),
    db.from("invoices").select("*").eq("modifies_id", id).order("created_at"),
    i.modifies_id ? db.from("invoices").select("id, number, ncf").eq("id", i.modifies_id).maybeSingle() : null,
  ]);
  if (!companyRes.data) throw new Error("No se pudieron leer los datos de la empresa");
  const payments = unwrap(paymentsRes, "los cobros") ?? [];
  const credits = unwrap(creditsRes, "las notas de crédito") ?? [];
  const today = todayRD();
  const money = (n: number) => formatMoney(n, i.currency);
  const isCredit = i.ecf_type === "34";
  const netLeft = Math.round((i.subtotal - i.discount - credits.reduce((s, c) => s + c.subtotal, 0)) * 100) / 100;
  const over30 = Date.parse(today) - Date.parse(i.issue_date) > 30 * 864e5;

  return (
    <div className="max-w-3xl space-y-6">
      {back}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-heading text-2xl font-semibold tracking-tight">{i.number}, {i.client_name}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {isCredit ? (
              <>Nota de crédito a <Link href={`/finanzas/facturas/${original?.data?.id}`} className="underline">{original?.data?.number}</Link></>
            ) : (
              `${invoiceState(i, today)}${i.balance > 0 ? `: falta ${money(i.balance)}, vence el ${formatDate(i.due_date!)}` : ""}`
            )}
          </p>
        </div>
      </div>
      <ShareInvoice path={`/factura/${i.token}`} message={`Hola, le comparto ${isCredit ? "la nota de crédito" : "la factura"} ${i.ncf ?? i.number}:`} />

      {!i.ncf ? (
        <Section title="Comprobante de la DGII">
          <SaveForm action={setNcf.bind(null, i.id)} submit="Anotar comprobante" confirm="Sí, está bien escrito">
            <p className="text-sm text-muted-foreground">Mientras no lo tenga, el papel dice que no tiene valor fiscal.</p>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field id="ncf" label="Número (e-NCF)"><Input id="ncf" name="ncf" placeholder={`E${i.ecf_type}0000000001`} required /></Field>
              <Field id="ncf_expires" label="Válido hasta"><Input id="ncf_expires" name="ncf_expires" type="date" /></Field>
            </div>
          </SaveForm>
        </Section>
      ) : null}

      {payments.length ? (
        <Section title="Cobros">
          <ul className="divide-y divide-border">
            {payments.map((p) => {
              const withheld = p.withheld_isr + p.withheld_itbis;
              return (
                <li key={p.id} className="flex flex-wrap items-start justify-between gap-3 py-3 text-sm">
                  <div className={p.voided_at ? "text-muted-foreground line-through" : ""}>
                    <p className="font-medium tabular-nums">{money(p.amount)}</p>
                    <p>{[formatDate(p.paid_on), p.reference, withheld ? `retuvo ${money(withheld)}` : null].filter(Boolean).join(", ")}</p>
                  </div>
                  {p.voided_at ? <span className="text-muted-foreground">Anulado</span> : (
                    <ActionButton action={voidPayment.bind(null, p.id)} label="Anular" confirm="Sí, anularlo" variant="ghost" size="sm" />
                  )}
                </li>
              );
            })}
          </ul>
        </Section>
      ) : null}

      {!isCredit && i.balance > 0 ? (
        <Section title="Registrar un cobro">
          <SaveForm key={i.updated_at} action={addPayment.bind(null, i.id)} submit="Registrar cobro">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field id="amount" label={i.currency === "USD" ? "Monto recibido, en dólares" : "Monto recibido"}><Input id="amount" name="amount" inputMode="decimal" defaultValue={i.balance} required /></Field>
              <Field id="paid_on" label="Fecha"><Input id="paid_on" name="paid_on" type="date" max={today} defaultValue={today} required /></Field>
              <Field id="deposit_code" label="Dónde entró">
                <select id="deposit_code" name="deposit_code" defaultValue={i.currency === "USD" ? "1103" : "1102"} className={selectClass}>
                  {DEPOSIT_ACCOUNTS.map(([code, label]) => <option key={code} value={code}>{label}</option>)}
                </select>
              </Field>
              <Field id="reference" label="Referencia" hint="Número de transferencia o cheque."><Input id="reference" name="reference" /></Field>
              {i.currency === "USD" ? (
                <Field id="exchange_rate" label="Tasa del dólar ese día"><Input id="exchange_rate" name="exchange_rate" inputMode="decimal" defaultValue={i.exchange_rate} required /></Field>
              ) : null}
            </div>
            <details>
              <summary className="cursor-pointer text-sm">El cliente retuvo impuestos</summary>
              <div className="mt-3 grid gap-4 sm:grid-cols-2">
                <Field id="withheld_isr" label="ISR retenido"><Input id="withheld_isr" name="withheld_isr" inputMode="decimal" /></Field>
                <Field id="withheld_itbis" label="ITBIS retenido"><Input id="withheld_itbis" name="withheld_itbis" inputMode="decimal" /></Field>
              </div>
              <p className="mt-2 text-xs text-muted-foreground">Réstalo del monto recibido: lo retenido también salda la factura.</p>
            </details>
          </SaveForm>
        </Section>
      ) : null}

      <InvoicePaper invoice={i} lines={lines} company={companyRes.data} modifies={original?.data} />

      {credits.length ? (
        <Section title="Notas de crédito">
          <ul className="space-y-2 text-sm">
            {credits.map((c) => (
              <li key={c.id} className="flex justify-between gap-4">
                <Link href={`/finanzas/facturas/${c.id}`} className="underline">{c.number}, {c.reason}</Link>
                <span className="tabular-nums">{money(-c.total)}</span>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      {!isCredit && netLeft > 0 ? (
        <Section title="Corregir o anular">
          <SaveForm key={netLeft} action={creditInvoice.bind(null, i.id)} submit="Emitir nota de crédito" confirm="Sí, emitirla: no se puede deshacer">
            <p className="text-sm text-muted-foreground">
              Una factura emitida se corrige con una nota de crédito.
              {over30 ? " Esta factura tiene más de 30 días, así que la DGII no permite rebajar el ITBIS." : ""}
            </p>
            <fieldset className="space-y-2 text-sm">
              <legend className="sr-only">Cuánto rebajar</legend>
              <label className="flex items-center gap-2"><input type="radio" name="scope" value="total" required className="accent-primary" /> Anular todo lo que queda</label>
              <label className="flex items-center gap-2"><input type="radio" name="scope" value="parcial" className="accent-primary" /> Rebajar una parte</label>
            </fieldset>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field id="net" label="Cuánto, sin ITBIS" hint={`Solo si es una parte. Hasta ${money(netLeft)}.`}><Input id="net" name="net" inputMode="decimal" /></Field>
              <Field id="reason" label="Motivo"><Input id="reason" name="reason" maxLength={90} required /></Field>
            </div>
          </SaveForm>
        </Section>
      ) : null}
    </div>
  );
}
