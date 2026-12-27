import type { Database } from "@/types/database.types";

type T = Database["public"]["Tables"];
export type FinanceClient = T["crm_accounts"]["Row"];
export type LedgerAccount = T["ledger_accounts"]["Row"];
export type BillingService = T["billing_services"]["Row"];
export type ClientPrice = T["client_prices"]["Row"];

export const LEDGER_GROUPS = [
  ["1", "Activos: lo que tenemos"],
  ["2", "Pasivos: lo que debemos"],
  ["3", "Capital"],
  ["4", "Ingresos"],
  ["5", "Costos: lo que cuesta cada producción"],
  ["6", "Gastos: lo que cuesta operar"],
] as const;

/** "27 de diciembre de 2026" */
export const formatDate = (date: string) =>
  new Intl.DateTimeFormat("es-DO", { dateStyle: "long", timeZone: "UTC" }).format(new Date(`${date}T12:00:00Z`));

// "1-31-12345-6" -> "131123456"
export const digits = (v: string) => v.replace(/[\s-]/g, "");

/** Lo que impide hacerle una factura con crédito fiscal a este cliente. */
export function missingFiscalData(c: FinanceClient): string[] {
  const missing: string[] = [];
  if (!c.legal_name) missing.push("razón social");
  if (!c.rnc) missing.push(c.is_foreign ? "identificación" : "RNC o cédula");
  else if (!c.is_foreign && !/^(\d{9}|\d{11})$/.test(digits(c.rnc))) missing.push("RNC válido");
  if (!c.address) missing.push("dirección");
  return missing;
}

export type Invoice = T["invoices"]["Row"];
export type InvoiceLine = T["invoice_lines"]["Row"];
export type InvoicePayment = T["invoice_payments"]["Row"];
export type Company = T["company_settings"]["Row"];

export const ECF_TYPES = [
  ["31", "Crédito fiscal", "Para empresas y negocios con RNC."],
  ["32", "Consumo", "Para quien no va a usarla en sus impuestos."],
  ["44", "Régimen especial", "Zonas francas y otros exentos. Sin ITBIS."],
  ["45", "Gubernamental", "Para instituciones del Estado."],
  ["46", "Exportación", "Ventas al exterior. Sin ITBIS."],
] as const;
export const ecfLabel = (type: string) =>
  type === "34" ? "Nota de crédito" : (ECF_TYPES.find(([t]) => t === type)?.[1] ?? type);

export const DEPOSIT_ACCOUNTS = [
  ["1102", "Banco en pesos"],
  ["1103", "Banco en dólares"],
  ["1101", "Caja (efectivo)"],
] as const;

const round2 = (n: number) => Math.round(Number((n * 100).toFixed(4))) / 100;

/** Solo para ir viendo el total mientras se escribe: el que vale lo calcula
 *  save_invoice() en la base, con esta misma fórmula. */
export function previewTotals(lines: { quantity: number; unit_price: number; taxable: boolean }[], discount: number) {
  const totals = lines.map((l) => ({ ...l, total: round2(round2(l.quantity) * round2(l.unit_price)) }));
  const subtotal = round2(totals.reduce((sum, l) => sum + l.total, 0));
  const taxable = totals.reduce((sum, l) => sum + (l.taxable ? l.total : 0), 0);
  const tax = subtotal ? round2((taxable - (discount * taxable) / subtotal) * 0.18) : 0;
  return { subtotal, tax, total: round2(subtotal - discount + tax) };
}

export const isOverdue = (i: Invoice, today: string) => i.balance > 0 && !!i.due_date && i.due_date < today;

/** Sin comprobante de la DGII no es una factura fiscal, y el papel lo dice. */
export function invoiceState(i: Invoice, today: string): string {
  if (i.status === "borrador") return "Borrador";
  if (i.ecf_type === "34") return "Emitida";
  if (i.balance < 0) return "A favor del cliente";
  if (i.balance === 0) return "Saldada";
  return isOverdue(i, today) ? "Vencida" : "Por cobrar";
}
