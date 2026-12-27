"use client";

import { useState } from "react";
import Link from "next/link";
import { addExpense } from "@/app/finanzas/actions";
import { PaymentFields, applyWithholding, emptyPayment, paymentDraft } from "@/components/finanzas/payment-fields";
import { SaveForm } from "@/components/finanzas/save-form";
import { Field, selectClass } from "@/components/oficina/job-form";
import { Input } from "@/components/ui/input";
import { formatMoney } from "@/lib/data/crm";
import { DGII_EXPENSE_TYPES, cents, toNumber, type LedgerAccount, type Supplier } from "@/lib/finanzas/shared";
import type { ExpenseDraft } from "@/lib/finanzas/validation";

// Comprobantes cuyo ITBIS se puede descontar.
const CREDITABLE = /^(E(31|33|41|45)|B(01|03|11|15))/i;

export function ExpenseForm({ initial, suppliers, accounts, today }: {
  initial: ExpenseDraft;
  suppliers: Supplier[];
  accounts: LedgerAccount[];
  today: string;
}) {
  const [d, setD] = useState(initial);
  const [paid, setPaid] = useState(false);
  const supplier = suppliers.find((s) => s.id === d.supplier_id);
  const person = supplier?.kind === "persona";
  const [p, setP] = useState(() => emptyPayment(today, d.currency, "", person));

  const net = cents(toNumber(d.services_amount) + toNumber(d.goods_amount));
  const total = cents(net + toNumber(d.tax_amount) + toNumber(d.selective_tax) + toNumber(d.other_taxes) + toNumber(d.tip));
  const bill = { net, tax: toNumber(d.tax_amount), due: total };

  // Cambiar el gasto rehace el pago: siempre cubre el total, con su retención.
  function set(patch: Partial<ExpenseDraft>, choice = p.withholding) {
    const next = { ...d, ...patch };
    const n = cents(toNumber(next.services_amount) + toNumber(next.goods_amount));
    const tax = toNumber(next.tax_amount);
    const due = cents(n + tax + toNumber(next.selective_tax) + toNumber(next.other_taxes) + toNumber(next.tip));
    setD(next);
    setP((v) => applyWithholding(v, choice, { net: n, tax, due }));
  }
  function pickSupplier(id: string) {
    const s = suppliers.find((x) => x.id === id);
    if (!s) return;
    set(
      { supplier_id: id, credit_days: s.credit_days, ...(s.ledger_account_id ? { ledger_account_id: s.ledger_account_id } : {}) },
      s.kind === "persona" ? "" : "no",
    );
  }
  const suggested = String(cents(net * 0.18));

  return (
    <SaveForm action={() => addExpense(d, paid ? paymentDraft(p) : null)} submit="Registrar gasto" goTo="/finanzas/gastos">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="supplier_id" label="Suplidor">
          <select id="supplier_id" value={d.supplier_id} onChange={(e) => pickSupplier(e.target.value)} required className={selectClass}>
            <option value="" disabled>Elige uno</option>
            {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          <Link href="/finanzas/suplidores/nuevo" className="text-xs underline">Agregar un suplidor</Link>
        </Field>
        <Field id="description" label="Qué se compró"><Input id="description" value={d.description} onChange={(e) => set({ description: e.target.value })} required /></Field>
        <Field id="ledger_account_id" label="Cuenta">
          <select id="ledger_account_id" value={d.ledger_account_id} onChange={(e) => set({ ledger_account_id: e.target.value })} required className={selectClass}>
            <option value="" disabled>Elige una</option>
            {accounts.filter((a) => a.active).map((a) => <option key={a.id} value={a.id}>{a.code} {a.name}</option>)}
          </select>
        </Field>
        <Field id="dgii_type" label="Tipo de gasto para la DGII">
          <select id="dgii_type" value={d.dgii_type} onChange={(e) => set({ dgii_type: e.target.value as ExpenseDraft["dgii_type"] })} className={selectClass}>
            {DGII_EXPENSE_TYPES.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
          </select>
        </Field>
        <Field id="ncf" label="Comprobante (NCF)" hint="Déjalo vacío si no dieron uno con crédito fiscal.">
          <Input id="ncf" value={d.ncf} onChange={(e) => set({ ncf: e.target.value, tax_creditable: CREDITABLE.test(e.target.value.trim()) })} />
        </Field>
        <Field id="issue_date" label="Fecha de la factura"><Input id="issue_date" type="date" max={today} value={d.issue_date} onChange={(e) => set({ issue_date: e.target.value })} required /></Field>
        <Field id="currency" label="Moneda">
          <select id="currency" value={d.currency} onChange={(e) => { const currency = e.target.value as "DOP" | "USD"; set({ currency }); setP((v) => ({ ...v, source_code: currency === "USD" ? "1103" : "1102" })); }} className={selectClass}>
            <option value="DOP">Pesos</option>
            <option value="USD">Dólares</option>
          </select>
        </Field>
        {d.currency === "USD" ? (
          <Field id="exchange_rate" label="Tasa del dólar">
            <Input id="exchange_rate" inputMode="decimal" value={d.exchange_rate} onChange={(e) => { set({ exchange_rate: e.target.value }); setP((v) => ({ ...v, exchange_rate: e.target.value })); }} required />
          </Field>
        ) : null}
      </div>

      <h2 className="pt-2 font-medium">Montos</h2>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field id="services_amount" label="Servicios, sin ITBIS"><Input id="services_amount" inputMode="decimal" value={d.services_amount} onChange={(e) => set({ services_amount: e.target.value })} /></Field>
        <Field id="goods_amount" label="Artículos, sin ITBIS"><Input id="goods_amount" inputMode="decimal" value={d.goods_amount} onChange={(e) => set({ goods_amount: e.target.value })} /></Field>
        <Field id="tax_amount" label="ITBIS">
          <Input id="tax_amount" inputMode="decimal" value={d.tax_amount} onChange={(e) => set({ tax_amount: e.target.value })} />
          {net > 0 && !d.tax_amount ? <button type="button" className="text-xs underline" onClick={() => set({ tax_amount: suggested })}>Poner el 18%: {formatMoney(Number(suggested), d.currency)}</button> : null}
        </Field>
      </div>
      <details>
        <summary className="cursor-pointer text-sm">Propina y otros impuestos</summary>
        <div className="mt-3 grid gap-4 sm:grid-cols-3">
          <Field id="tip" label="Propina legal (10%)"><Input id="tip" inputMode="decimal" value={d.tip} onChange={(e) => set({ tip: e.target.value })} /></Field>
          <Field id="selective_tax" label="Impuesto selectivo" hint="Sale en teléfono, internet y seguros."><Input id="selective_tax" inputMode="decimal" value={d.selective_tax} onChange={(e) => set({ selective_tax: e.target.value })} /></Field>
          <Field id="other_taxes" label="Otros impuestos"><Input id="other_taxes" inputMode="decimal" value={d.other_taxes} onChange={(e) => set({ other_taxes: e.target.value })} /></Field>
        </div>
      </details>
      {CREDITABLE.test(d.ncf.trim()) && toNumber(d.tax_amount) > 0 ? (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={d.tax_creditable} onChange={(e) => set({ tax_creditable: e.target.checked })} className="accent-primary" />
          Descontar este ITBIS del que cobramos
        </label>
      ) : null}
      <p className="text-base font-semibold tabular-nums">Total: {formatMoney(total, d.currency)}</p>

      <label className="flex items-center gap-2 text-sm font-medium">
        <input type="checkbox" checked={paid} onChange={(e) => { setPaid(e.target.checked); setP((v) => applyWithholding(v, v.withholding, bill)); }} className="accent-primary" /> Ya se pagó
      </label>
      {paid ? (
        <div className="rounded-xl border border-border bg-card p-4">
          <PaymentFields value={p} onChange={setP} currency={d.currency} today={today} bill={bill} person={person} />
        </div>
      ) : (
        <Field id="credit_days" label="Días para pagarlo"><Input id="credit_days" type="number" min={0} max={365} value={String(d.credit_days)} onChange={(e) => set({ credit_days: e.target.value })} required className="max-w-40" /></Field>
      )}
    </SaveForm>
  );
}
