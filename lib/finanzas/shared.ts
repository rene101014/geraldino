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
