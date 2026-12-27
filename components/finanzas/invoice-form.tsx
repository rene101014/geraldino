"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { deleteDraft, issueInvoice, saveInvoice, type SaveState } from "@/app/finanzas/actions";
import { Field, selectClass } from "@/components/oficina/job-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { formatMoney } from "@/lib/data/crm";
import type { InvoiceFormData } from "@/lib/finanzas/load";
import { ECF_TYPES, previewTotals } from "@/lib/finanzas/shared";
import type { Draft } from "@/lib/finanzas/validation";

type Line = Draft["lines"][number];
const EMPTY: Line = { service_id: "", description: "", quantity: "1", unit_price: "", taxable: true };
const num = (v: string) => Number(v.replace(/,/g, "")) || 0;

export function InvoiceForm({ id, initial, data, quoteTotal }: {
  id: string | null;
  initial: Draft;
  data: InvoiceFormData;
  /** Total de la cotización de origen, para avisar si no coincide. */
  quoteTotal?: number;
}) {
  const router = useRouter();
  const [d, setD] = useState<Draft>({ ...initial, lines: initial.lines.length ? initial.lines : [EMPTY] });
  const [error, setError] = useState<string>();
  const [armed, setArmed] = useState<"emitir" | "borrar">();
  const [pending, start] = useTransition();
  const set = (patch: Partial<Draft>) => setD((v) => ({ ...v, ...patch }));
  const setLine = (at: number, patch: Partial<Line>) =>
    setD((v) => ({ ...v, lines: v.lines.map((l, i) => (i === at ? { ...l, ...patch } : l)) }));

  const discount = num(d.discount);
  const totals = previewTotals(d.lines.map((l) => ({ quantity: num(l.quantity), unit_price: num(l.unit_price), taxable: l.taxable })), discount);
  const money = (n: number) => formatMoney(n, d.currency);
  const type = ECF_TYPES.find(([t]) => t === d.ecf_type);

  function priceFor(serviceId: string, accountId: string, currency: string) {
    const key = currency === "USD" ? "price_usd" : "price_dop";
    const special = data.prices.find((p) => p.service_id === serviceId && p.account_id === accountId)?.[key];
    return special ?? data.services.find((s) => s.id === serviceId)?.[key] ?? null;
  }
  // Al cambiar de cliente o moneda, los servicios de la lista toman su precio.
  function reprice(patch: { account_id?: string; currency?: "DOP" | "USD" }) {
    const next = { ...d, ...patch };
    return next.lines.map((l) => {
      if (!l.service_id) return l;
      const price = priceFor(l.service_id, next.account_id, next.currency);
      return { ...l, unit_price: price === null ? "" : String(price) };
    });
  }
  function pickClient(account_id: string) {
    const c = data.clients.find((x) => x.id === account_id);
    set({
      account_id,
      lines: reprice({ account_id }),
      ...(c ? { credit_days: c.credit_days, ecf_type: c.rnc && !c.is_foreign ? "31" : "32" } : {}),
    });
  }
  function pickService(at: number, service_id: string) {
    const s = data.services.find((x) => x.id === service_id);
    if (!s) return setLine(at, { service_id: "" });
    const price = priceFor(service_id, d.account_id, d.currency);
    setLine(at, { service_id, description: s.name, taxable: s.taxable, unit_price: price === null ? "" : String(price) });
  }

  function run(work: () => Promise<SaveState>, done: (r: SaveState) => void) {
    start(async () => {
      const r = await work();
      setError(r.error);
      if (r.error) return;
      toast.success(r.ok);
      done(r);
    });
  }
  const save = () => run(() => saveInvoice(id, d), (r) => { if (!id) router.push(`/finanzas/facturas/${r.id}`); });
  const issue = () => run(() => issueInvoice(id!, d), () => router.refresh());

  return (
    <form className="space-y-6" onSubmit={(e) => { e.preventDefault(); save(); }}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="account_id" label="Cliente">
          <select id="account_id" value={d.account_id} onChange={(e) => pickClient(e.target.value)} required className={selectClass}>
            <option value="" disabled>Elige uno</option>
            {data.clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </Field>
        <Field id="ecf_type" label="Tipo de comprobante" hint={type?.[2]}>
          <select id="ecf_type" value={d.ecf_type} onChange={(e) => set({ ecf_type: e.target.value as Draft["ecf_type"] })} className={selectClass}>
            {ECF_TYPES.map(([t, label]) => <option key={t} value={t}>{label}</option>)}
          </select>
        </Field>
        <Field id="issue_date" label="Fecha">
          <Input id="issue_date" type="date" value={d.issue_date} onChange={(e) => set({ issue_date: e.target.value })} required />
        </Field>
        <Field id="credit_days" label="Días de crédito" hint="0 si paga al contado.">
          <Input id="credit_days" type="number" min={0} max={365} value={String(d.credit_days)} onChange={(e) => set({ credit_days: e.target.value })} required />
        </Field>
        <Field id="currency" label="Moneda">
          <select id="currency" value={d.currency} onChange={(e) => { const currency = e.target.value as "DOP" | "USD"; set({ currency, lines: reprice({ currency }) }); }} className={selectClass}>
            <option value="DOP">Pesos</option>
            <option value="USD">Dólares</option>
          </select>
        </Field>
        {d.currency === "USD" ? (
          <Field id="exchange_rate" label="Tasa del dólar" hint="La que publica la DGII para la fecha de la factura.">
            <Input id="exchange_rate" inputMode="decimal" value={d.exchange_rate} onChange={(e) => set({ exchange_rate: e.target.value })} required />
          </Field>
        ) : null}
      </div>

      <fieldset className="space-y-3">
        <legend className="font-medium">Qué se factura</legend>
        <ul className="divide-y divide-border rounded-xl border border-border bg-card">
          {d.lines.map((l, i) => (
            <li key={i} className="grid gap-3 p-4 sm:grid-cols-[1fr_5rem_8rem_auto] sm:items-start">
              <div className="space-y-2">
                {data.services.length ? (
                  <select aria-label={`Servicio de la línea ${i + 1}`} value={l.service_id} onChange={(e) => pickService(i, e.target.value)} className={selectClass}>
                    <option value="">Fuera de la lista</option>
                    {data.services.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </select>
                ) : null}
                <Input aria-label={`Descripción de la línea ${i + 1}`} placeholder="Descripción" value={l.description} onChange={(e) => setLine(i, { description: e.target.value })} required />
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={l.taxable} onChange={(e) => setLine(i, { taxable: e.target.checked })} className="accent-primary" /> Lleva ITBIS
                </label>
              </div>
              <Input aria-label={`Cantidad de la línea ${i + 1}`} inputMode="decimal" value={l.quantity} onChange={(e) => setLine(i, { quantity: e.target.value })} required />
              <Input aria-label={`Precio de la línea ${i + 1}`} inputMode="decimal" placeholder="Precio" value={l.unit_price} onChange={(e) => setLine(i, { unit_price: e.target.value })} required />
              <Button type="button" variant="ghost" size="icon" aria-label={`Quitar la línea ${i + 1}`} disabled={d.lines.length === 1} onClick={() => set({ lines: d.lines.filter((_, x) => x !== i) })}>
                <Trash2 className="size-4" aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
        <Button type="button" variant="outline" size="sm" onClick={() => set({ lines: [...d.lines, EMPTY] })}>
          <Plus className="size-4" aria-hidden /> Agregar línea
        </Button>
      </fieldset>

      <div className="grid gap-6 sm:grid-cols-2">
        <Field id="notes" label="Nota para el cliente">
          <Textarea id="notes" rows={3} value={d.notes} onChange={(e) => set({ notes: e.target.value })} />
        </Field>
        <div className="space-y-3">
          <Field id="discount" label="Descuento, sin ITBIS">
            <Input id="discount" inputMode="decimal" value={d.discount} onChange={(e) => set({ discount: e.target.value })} />
          </Field>
          <dl className="space-y-1.5 text-sm">
            <div className="flex justify-between"><dt>Subtotal</dt><dd className="tabular-nums">{money(totals.subtotal)}</dd></div>
            <div className="flex justify-between"><dt>ITBIS (18%)</dt><dd className="tabular-nums">{money(totals.tax)}</dd></div>
            <div className="flex justify-between text-base font-semibold"><dt>Total</dt><dd className="tabular-nums">{money(totals.total)}</dd></div>
          </dl>
          {quoteTotal !== undefined && quoteTotal !== totals.total ? (
            <p className="text-sm text-muted-foreground">La cotización era de {money(quoteTotal)}.</p>
          ) : null}
        </div>
      </div>

      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="outline" disabled={pending}>{pending ? "Un momento…" : "Guardar borrador"}</Button>
        {id ? (
          <>
            <Button type="button" disabled={pending} onBlur={() => setArmed(undefined)} onClick={() => (armed === "emitir" ? (setArmed(undefined), issue()) : setArmed("emitir"))}>
              {armed === "emitir" ? "Sí, emitir: ya no se podrá cambiar" : "Emitir factura"}
            </Button>
            <Button type="button" variant="ghost" disabled={pending} onBlur={() => setArmed(undefined)} onClick={() => (armed === "borrar" ? run(() => deleteDraft(id), () => router.push("/finanzas/facturas")) : setArmed("borrar"))}>
              {armed === "borrar" ? "Sí, borrarlo" : "Borrar borrador"}
            </Button>
          </>
        ) : null}
      </div>
    </form>
  );
}
