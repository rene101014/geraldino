"use client";

import { Field, selectClass } from "@/components/oficina/job-form";
import { Input } from "@/components/ui/input";
import { formatMoney } from "@/lib/data/crm";
import { SOURCE_ACCOUNTS, WITHHOLDINGS, cents, toNumber } from "@/lib/finanzas/shared";
import type { ExpensePaymentDraft } from "@/lib/finanzas/validation";

export type PaymentState = ExpensePaymentDraft & {
  /** "" = falta elegir, "no" = no se retiene, o la clave de WITHHOLDINGS. */
  withholding: string;
};

export const emptyPayment = (today: string, currency: string, rate: string, needsChoice: boolean): PaymentState => ({
  paid_on: today, amount: "", withheld_isr: "", withheld_itbis: "", isr_type: null, exchange_rate: rate,
  source_code: currency === "USD" ? "1103" : "1102", reference: "", withholding: needsChoice ? "" : "no",
});

/** Lo que toca retener y lo que queda por pagar, para cubrir `due` completo. */
export function applyWithholding(p: PaymentState, choice: string, bill: { net: number; tax: number; due: number }): PaymentState {
  const w = WITHHOLDINGS.find((x) => x.key === choice);
  const isr = w ? cents(bill.net * w.isr) : 0;
  const itbis = w ? bill.tax : 0;
  return {
    ...p,
    withholding: choice,
    withheld_isr: isr ? String(isr) : "",
    withheld_itbis: itbis ? String(itbis) : "",
    isr_type: w?.type ?? null,
    amount: String(Math.max(0, cents(bill.due - isr - itbis))),
  };
}

export const paymentDraft = (p: PaymentState): ExpensePaymentDraft => {
  const { withholding, ...draft } = p;
  // Sin ISR retenido no hay motivo que reportar.
  return withholding && toNumber(draft.withheld_isr) ? draft : { ...draft, isr_type: null };
};

export function PaymentFields({ value: p, onChange, currency, today, bill, person }: {
  value: PaymentState;
  onChange: (p: PaymentState) => void;
  currency: string;
  today: string;
  /** `net` y `tax`: lo que falta por retener. `due`: lo que se debe. */
  bill: { net: number; tax: number; due: number };
  person: boolean;
}) {
  const set = (patch: Partial<PaymentState>) => onChange({ ...p, ...patch });
  const pays = SOURCE_ACCOUNTS.find(([code]) => code === p.source_code)?.[1];
  return (
    <div className="space-y-4">
      {person ? (
        <Field id="withholding" label="Retención de impuestos" hint="A una persona física la empresa le retiene y se lo paga a la DGII. Si hay duda, pregúntale al contador.">
          <select id="withholding" value={p.withholding} onChange={(e) => onChange(applyWithholding(p, e.target.value, bill))} required className={selectClass}>
            <option value="" disabled>Elige por qué se le paga</option>
            {WITHHOLDINGS.map((w) => <option key={w.key} value={w.key}>{w.label}: {w.isr * 100}% de ISR</option>)}
            <option value="no">No retener</option>
          </select>
        </Field>
      ) : null}
      {p.withholding && p.withholding !== "no" ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="withheld_isr" label="ISR retenido"><Input id="withheld_isr" inputMode="decimal" value={p.withheld_isr} onChange={(e) => set({ withheld_isr: e.target.value })} /></Field>
          <Field id="withheld_itbis" label="ITBIS retenido"><Input id="withheld_itbis" inputMode="decimal" value={p.withheld_itbis} onChange={(e) => set({ withheld_itbis: e.target.value })} /></Field>
        </div>
      ) : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="pay_amount" label={currency === "USD" ? "Monto pagado, en dólares" : "Monto pagado"} hint={`Se deben ${formatMoney(bill.due, currency)}.`}>
          <Input id="pay_amount" inputMode="decimal" value={p.amount} onChange={(e) => set({ amount: e.target.value })} required />
        </Field>
        <Field id="paid_on" label="Fecha del pago"><Input id="paid_on" type="date" max={today} value={p.paid_on} onChange={(e) => set({ paid_on: e.target.value })} required /></Field>
        <Field id="source_code" label="De dónde salió" hint={p.source_code === "2110" || p.source_code === "2109" ? `Queda anotado como deuda: ${pays?.toLowerCase()}.` : undefined}>
          <select id="source_code" value={p.source_code} onChange={(e) => set({ source_code: e.target.value as PaymentState["source_code"] })} className={selectClass}>
            {SOURCE_ACCOUNTS.map(([code, label]) => <option key={code} value={code}>{label}</option>)}
          </select>
        </Field>
        <Field id="pay_reference" label="Referencia"><Input id="pay_reference" value={p.reference} onChange={(e) => set({ reference: e.target.value })} /></Field>
        {currency === "USD" ? (
          <Field id="pay_rate" label="Tasa del dólar ese día"><Input id="pay_rate" inputMode="decimal" value={p.exchange_rate} onChange={(e) => set({ exchange_rate: e.target.value })} required /></Field>
        ) : null}
      </div>
    </div>
  );
}
