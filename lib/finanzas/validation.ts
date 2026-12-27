import { z } from "zod";
import { digits } from "@/lib/finanzas/shared";

const optional = z.string().trim().max(300, "Hay un texto demasiado largo.").transform((v) => v || null);
const email = z.union([z.literal(""), z.string().trim().email("Ese correo no es válido.")]).transform((v) => v || null);
// Acepta "5,000.00", como se escribe aquí.
export const price = z
  .string()
  .trim()
  .transform((v) => (v ? Number(v.replace(/,/g, "")) : null))
  .refine((v) => v === null || (Number.isFinite(v) && v >= 0 && v < 1e10), "Revisa los precios: solo números.")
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
