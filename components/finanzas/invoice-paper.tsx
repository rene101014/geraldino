import { formatMoney } from "@/lib/data/crm";
import { formatDate, ecfLabel, type Company, type Invoice, type InvoiceLine } from "@/lib/finanzas/shared";

/** La factura tal como la recibe el cliente. */
export function InvoicePaper({ invoice: i, lines, company, modifies }: {
  invoice: Invoice;
  lines: InvoiceLine[];
  company: Company;
  modifies?: Pick<Invoice, "number" | "ncf"> | null;
}) {
  const money = (n: number) => formatMoney(n, i.currency);
  const credit = i.ecf_type === "34";
  return (
    <article className="rounded-xl border border-border bg-white p-6 text-sm text-neutral-900 sm:p-10 print:border-0 print:p-0">
      <header className="flex flex-wrap justify-between gap-6 border-b border-neutral-200 pb-6">
        <div>
          <p className="font-heading text-xl font-semibold">{company.legal_name || "Geraldino Casa Productora"}</p>
          {company.rnc ? <p>RNC {company.rnc}</p> : null}
          {[company.address, company.phone, company.email].filter(Boolean).map((v) => <p key={v} className="text-neutral-600">{v}</p>)}
        </div>
        <div className="sm:text-right">
          <p className="text-base font-semibold">{credit ? "Nota de crédito" : i.ncf ? `Factura de ${ecfLabel(i.ecf_type).toLowerCase()}` : "Factura proforma"}</p>
          <p>{i.number}</p>
          {i.ncf ? <p>{i.ncf.startsWith("E") ? "e-NCF" : "NCF"} {i.ncf}</p> : null}
          {i.ncf_expires ? <p>Válido hasta {formatDate(i.ncf_expires)}</p> : null}
          <p className="text-neutral-600">Fecha: {formatDate(i.issue_date)}</p>
          {!credit && i.due_date ? <p className="text-neutral-600">{i.credit_days ? `Vence: ${formatDate(i.due_date)}` : "Al contado"}</p> : null}
        </div>
      </header>

      <div className="py-6">
        <p className="font-medium">{i.client_name}</p>
        {i.client_tax_id ? <p>RNC o identificación: {i.client_tax_id}</p> : null}
        {i.client_address ? <p className="text-neutral-600">{i.client_address}</p> : null}
        {modifies ? <p className="mt-3">Modifica {modifies.ncf ?? modifies.number}</p> : null}
      </div>

      <table className="w-full">
        <thead>
          <tr className="border-b border-neutral-300 text-left">
            <th className="py-2 pr-2 font-medium">Descripción</th>
            <th className="hidden px-2 py-2 text-right font-medium sm:table-cell print:table-cell">Cant.</th>
            <th className="hidden px-2 py-2 text-right font-medium sm:table-cell print:table-cell">Precio</th>
            <th className="py-2 pl-2 text-right font-medium">Total</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((l) => (
            <tr key={l.id} className="border-b border-neutral-200 align-top">
              <td className="py-2.5 pr-2">
                {l.description}{l.taxable ? "" : " (exento)"}
                <span className="block text-neutral-600 sm:hidden print:hidden">{l.quantity} × {money(l.unit_price)}</span>
              </td>
              <td className="hidden px-2 py-2.5 text-right tabular-nums sm:table-cell print:table-cell">{l.quantity}</td>
              <td className="hidden px-2 py-2.5 text-right tabular-nums sm:table-cell print:table-cell">{money(l.unit_price)}</td>
              <td className="py-2.5 pl-2 text-right tabular-nums">{money(l.line_total)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <dl className="ml-auto mt-6 max-w-xs space-y-1.5">
        <Row label="Subtotal" value={money(i.subtotal)} />
        {i.discount ? <Row label="Descuento" value={money(-i.discount)} /> : null}
        <Row label="ITBIS" value={money(i.tax_amount)} />
        <div className="border-t border-neutral-300 pt-1.5 text-base font-semibold"><Row label="Total" value={money(i.total)} /></div>
        {i.currency === "USD" ? (
          <p className="pt-1 text-right text-neutral-600">
            Equivale a {formatMoney(Math.round(i.total * i.exchange_rate * 100) / 100, "DOP")} a la tasa de {i.exchange_rate}
          </p>
        ) : null}
      </dl>

      {i.notes ? <p className="mt-8 whitespace-pre-line">{i.notes}</p> : null}
      {company.payment_info && !credit ? (
        <div className="mt-6"><p className="font-medium">Cómo pagar</p><p className="whitespace-pre-line text-neutral-600">{company.payment_info}</p></div>
      ) : null}
      {!i.ncf ? <p className="mt-6 text-neutral-600">Este documento no tiene valor fiscal: no lleva comprobante de la DGII.</p> : null}
    </article>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return <div className="flex justify-between gap-4"><dt>{label}</dt><dd className="tabular-nums">{value}</dd></div>;
}
