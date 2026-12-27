import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { creditExpense, setModifiedNcf, voidExpense, voidExpensePayment } from "@/app/finanzas/actions";
import { PayExpenseForm } from "@/components/finanzas/pay-expense-form";
import { SaveForm } from "@/components/finanzas/save-form";
import { ActionButton } from "@/components/oficina/action-form";
import { Field } from "@/components/oficina/job-form";
import { Section } from "@/components/oficina/job-parts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatMoney } from "@/lib/data/crm";
import { unwrap } from "@/lib/data/fetch-or-throw";
import { DGII_EXPENSE_TYPES, cents, expenseState, formatDate } from "@/lib/finanzas/shared";
import { todayRD } from "@/lib/oficina/shared";
import { createClient } from "@/lib/supabase/server";

export default async function ExpensePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const db = await createClient();
  const { data: e } = await db.from("expenses").select("*").eq("id", id).maybeSingle();
  if (!e) notFound();
  const [supplierRes, accountRes, paymentsRes, creditsRes, original] = await Promise.all([
    db.from("suppliers").select("kind, bank_info").eq("id", e.supplier_id).maybeSingle(),
    db.from("ledger_accounts").select("code, name").eq("id", e.ledger_account_id).maybeSingle(),
    db.from("expense_payments").select("*").eq("expense_id", id).order("created_at"),
    db.from("expenses").select("*").eq("modifies_id", id).order("created_at"),
    e.modifies_id ? db.from("expenses").select("id, number").eq("id", e.modifies_id).maybeSingle() : null,
  ]);
  const payments = unwrap(paymentsRes, "los pagos") ?? [];
  const credits = unwrap(creditsRes, "las notas de crédito") ?? [];
  const live = { payments: payments.filter((p) => !p.voided_at), credits: credits.filter((c) => !c.voided_at) };
  const today = todayRD();
  const money = (n: number) => formatMoney(n, e.currency);

  const netLeft = cents(e.services_amount + e.goods_amount - live.credits.reduce((s, c) => s + c.services_amount + c.goods_amount, 0));
  const taxLeft = cents(e.tax_amount - live.credits.reduce((s, c) => s + c.tax_amount, 0));
  // La retención se calcula sobre el gasto entero, no sobre cada abono: si ya
  // se retuvo en uno, no se propone de nuevo.
  const withheld = live.payments.some((p) => p.withheld_isr || p.withheld_itbis);
  const person = supplierRes.data?.kind === "persona" && !withheld;

  const facts = [
    ["Comprobante", e.ncf ?? "Sin comprobante: no va en el 606"],
    ["Modifica a", e.modified_ncf],
    ["RNC o cédula", e.supplier_tax_id],
    ["Fecha", formatDate(e.issue_date)],
    ["Vence", e.balance > 0 ? formatDate(e.due_date) : null],
    ["Cuenta", `${accountRes.data?.code} ${accountRes.data?.name}`],
    ["Tipo para la DGII", DGII_EXPENSE_TYPES.find(([v]) => v === e.dgii_type)?.[1]],
    ["Servicios", e.services_amount ? money(e.services_amount) : null],
    ["Artículos", e.goods_amount ? money(e.goods_amount) : null],
    ["ITBIS", e.tax_amount ? `${money(e.tax_amount)}${e.tax_creditable ? "" : ", va al costo"}` : null],
    ["Impuesto selectivo", e.selective_tax ? money(e.selective_tax) : null],
    ["Otros impuestos", e.other_taxes ? money(e.other_taxes) : null],
    ["Propina", e.tip ? money(e.tip) : null],
    ["Tasa del dólar", e.currency === "USD" ? String(e.exchange_rate) : null],
  ].filter(([, v]) => v);

  return (
    <div className="max-w-3xl space-y-6">
      <Link href="/finanzas/gastos" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" aria-hidden /> Gastos
      </Link>
      <div>
        <h1 className="font-heading text-2xl font-semibold tracking-tight">{e.supplier_name}: {e.description}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {e.number}, {expenseState(e, today).toLowerCase()}{e.balance > 0 ? `: se deben ${money(e.balance)}` : ""}
          {original?.data ? <> a <Link href={`/finanzas/gastos/${original.data.id}`} className="underline">{original.data.number}</Link></> : null}
        </p>
      </div>

      <section className="rounded-xl border border-border bg-card p-5">
        <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
          {facts.map(([label, value]) => (
            <div key={label} className="flex justify-between gap-4"><dt className="text-muted-foreground">{label}</dt><dd className="text-right">{value}</dd></div>
          ))}
        </dl>
        <p className="mt-4 border-t border-border pt-3 text-right font-semibold tabular-nums">Total: {money(e.total)}</p>
      </section>

      {!e.voided_at && !e.modified_ncf && /^(E33|B03)/.test(e.ncf ?? "") ? (
        <Section title="Falta un dato de la nota de débito">
          <SaveForm action={setModifiedNcf.bind(null, e.id)} submit="Guardar">
            <Field id="modified_ncf" label="Comprobante que modifica" hint="Sale impreso en la nota. El 606 lo exige."><Input id="modified_ncf" name="ncf" required /></Field>
          </SaveForm>
        </Section>
      ) : null}

      {payments.length ? (
        <Section title="Pagos">
          <ul className="divide-y divide-border">
            {payments.map((p) => (
              <li key={p.id} className="flex flex-wrap items-start justify-between gap-3 py-3 text-sm">
                <div className={p.voided_at ? "text-muted-foreground line-through" : ""}>
                  <p className="font-medium tabular-nums">{money(p.amount)}</p>
                  <p>{[formatDate(p.paid_on), p.reference, p.withheld_isr ? `ISR retenido ${money(p.withheld_isr)}` : null, p.withheld_itbis ? `ITBIS retenido ${money(p.withheld_itbis)}` : null].filter(Boolean).join(", ")}</p>
                </div>
                {p.voided_at ? <span className="text-muted-foreground">Anulado</span> : (
                  <ActionButton action={voidExpensePayment.bind(null, p.id)} label="Anular" confirm="Sí, anularlo" variant="ghost" size="sm" />
                )}
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      {e.balance > 0 ? (
        <Section title="Registrar un pago">
          {supplierRes.data?.bank_info ? <p className="whitespace-pre-line text-sm">{supplierRes.data.bank_info}</p> : null}
          <PayExpenseForm key={e.updated_at} id={e.id} currency={e.currency} rate={e.exchange_rate} today={today} bill={{ net: netLeft, tax: taxLeft, due: e.balance }} person={person} />
        </Section>
      ) : null}

      {credits.length ? (
        <Section title="Notas de crédito">
          <ul className="space-y-2 text-sm">
            {credits.map((c) => (
              <li key={c.id} className={`flex justify-between gap-4 ${c.voided_at ? "text-muted-foreground line-through" : ""}`}>
                <Link href={`/finanzas/gastos/${c.id}`} className="underline">{c.ncf}</Link>
                <span className="tabular-nums">{money(-c.total)}</span>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      {!e.voided_at && !e.modifies_id && netLeft > 0 ? (
        <details className="rounded-xl border border-border bg-card p-5">
          <summary className="cursor-pointer font-medium">El suplidor dio una nota de crédito</summary>
          <div className="mt-4">
            <SaveForm key={netLeft} action={creditExpense.bind(null, e.id)} submit="Registrar nota de crédito">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field id="nc_ncf" label="Comprobante" hint="Empieza con E34 o B04."><Input id="nc_ncf" name="ncf" required /></Field>
                <Field id="nc_date" label="Fecha"><Input id="nc_date" name="issue_date" type="date" max={today} defaultValue={today} required /></Field>
                <Field id="nc_net" label="Monto, sin ITBIS" hint={`Hasta ${money(netLeft)}.`}><Input id="nc_net" name="net" inputMode="decimal" required /></Field>
                <Field id="nc_tax" label="ITBIS" hint={`Hasta ${money(taxLeft)}.`}><Input id="nc_tax" name="tax" inputMode="decimal" /></Field>
              </div>
            </SaveForm>
          </div>
        </details>
      ) : null}

      <div className="flex flex-wrap items-start gap-2">
        {!e.modifies_id ? (
          <Button asChild variant="outline" size="sm"><Link href={`/finanzas/gastos/nuevo?copiar=${e.id}`}>{e.voided_at ? "Registrarlo corregido" : "Registrar otro igual"}</Link></Button>
        ) : null}
        {!e.voided_at && !live.payments.length && !live.credits.length ? (
          <ActionButton action={voidExpense.bind(null, e.id)} label="Anular" confirm="Sí, anularlo" variant="ghost" size="sm" />
        ) : null}
      </div>
      {!e.voided_at && !e.modifies_id ? <p className="text-sm text-muted-foreground">Para corregir un error, anula y regístralo de nuevo. Si tiene pagos o notas, anúlalos primero.</p> : null}
    </div>
  );
}
