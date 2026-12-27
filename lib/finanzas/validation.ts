import { z } from "zod";
import { digits } from "@/lib/finanzas/shared";

const optionalLong = (max: number) => z.string().trim().max(max, "Hay un texto demasiado largo.").transform((v) => v || null);
const optional = optionalLong(300);
const email = z.union([z.literal(""), z.string().trim().email("Ese correo no es válido.")]).transform((v) => v || null);
// Acepta "5,000.00", como se escribe aquí.
export const price = z
  .string()
  .trim()
  .transform((v) => (v ? Number(v.replace(/,/g, "")) : null))
  .refine((v) => v === null || (Number.isFinite(v) && v >= 0 && v < 1e10), "Revisa los montos: solo números.")
  .transform((v) => (v === null ? null : Math.round(v * 100) / 100));

export const clientSchema = z
  .object({
    name: z.string().trim().min(1, "Escribe el nombre comercial."),
    legal_name: optional,
    is_foreign: z.boolean(),
    rnc: optional,
    address: optional,
    phone: optional,
    email,
    manager_name: optional,
    manager_id: optional,
    manager_phone: optional,
    manager_email: email,
    credit_days: z.coerce.number("Revisa los días de crédito.").int("Revisa los días de crédito.").min(0, "Revisa los días de crédito.").max(365, "El crédito llega hasta 365 días."),
  })
  .transform((d) => (d.is_foreign || !d.rnc ? d : { ...d, rnc: digits(d.rnc) }))
  .refine((d) => d.is_foreign || !d.rnc || /^(\d{9}|\d{11})$/.test(d.rnc), {
    message: "El RNC lleva 9 números y la cédula 11.",
  });

export const serviceSchema = z.object({
  name: z.string().trim().min(1, "Escribe el nombre del servicio."),
  price_dop: price,
  price_usd: price,
  taxable: z.boolean(),
  active: z.boolean(),
  ledger_account_id: z.string().uuid("Elige la cuenta de ingreso."),
});

export const ledgerSchema = z.object({
  code: z.string().trim().regex(/^[1-6]\d{3,7}$/, "El código empieza del 1 al 6 y lleva de 4 a 8 números."),
  name: z.string().trim().min(1, "Escribe el nombre de la cuenta."),
});

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Revisa la fecha.");
const money = price.transform((v) => v ?? 0);
const rate = z
  .string()
  .trim()
  .transform((v) => (v ? Number(v) : null))
  .refine((v) => v === null || (Number.isFinite(v) && v > 0 && v < 1000), "Revisa la tasa del dólar.");

export const companySchema = z.object({
  legal_name: z.string().trim().max(200),
  rnc: z.string().transform(digits).refine((v) => !v || /^\d{9}$/.test(v), "El RNC de la empresa lleva 9 números."),
  address: z.string().trim().max(300),
  phone: z.string().trim().max(60),
  email: z.union([z.literal(""), z.string().trim().email("Ese correo no es válido.")]),
  payment_info: z.string().trim().max(1000),
});

export const draftSchema = z
  .object({
    account_id: z.string().uuid("Elige el cliente."),
    quote_id: z.string().uuid().nullable(),
    ecf_type: z.enum(["31", "32", "44", "45", "46"]),
    currency: z.enum(["DOP", "USD"]),
    exchange_rate: rate,
    issue_date: date,
    credit_days: z.coerce.number("Revisa los días de crédito.").int("Revisa los días de crédito.").min(0, "Revisa los días de crédito.").max(365, "El crédito llega hasta 365 días."),
    discount: money,
    notes: optionalLong(1000),
    lines: z
      .array(
        z.object({
          service_id: z.string().transform((v) => v || null),
          description: z.string().trim().min(1, "Cada línea necesita una descripción.").max(500, "Hay una descripción demasiado larga."),
          quantity: price.refine((v) => v !== null && v > 0, "La cantidad tiene que ser mayor que cero."),
          unit_price: price.refine((v) => v !== null, "Cada línea necesita su precio."),
          taxable: z.boolean(),
        }),
      )
      .min(1, "Agrega al menos una línea.")
      .max(100, "Son demasiadas líneas para una factura."),
  })
  .refine((d) => d.currency === "DOP" || d.exchange_rate !== null, "Pon la tasa del dólar.");

/** Lo que manda el formulario, todavía como texto. */
export type Draft = z.input<typeof draftSchema>;

export const paymentSchema = z.object({
  paid_on: date,
  amount: money,
  withheld_isr: money,
  withheld_itbis: money,
  exchange_rate: rate,
  deposit_code: z.enum(["1101", "1102", "1103"], "Elige dónde entró el dinero."),
  reference: z.string().trim().max(200),
});
