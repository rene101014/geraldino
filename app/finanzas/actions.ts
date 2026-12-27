"use server";

import { revalidatePath } from "next/cache";
import { isFinance } from "@/lib/auth/member";
import {
  clientSchema,
  companySchema,
  draftSchema,
  ledgerSchema,
  paymentSchema,
  price,
  serviceSchema,
  type Draft,
} from "@/lib/finanzas/validation";
import { createClient } from "@/lib/supabase/server";

export type SaveState = { error?: string; ok?: string; id?: string };

const NO: SaveState = { error: "No tienes permiso para hacer esto." };
const FAILED: SaveState = { error: "No se pudo guardar. Intenta de nuevo." };
const text = (fd: FormData, key: string) => String(fd.get(key) ?? "");
const saved = (ok: string, id?: string): SaveState => {
  revalidatePath("/finanzas", "layout");
  return { ok, id };
};

export async function saveClient(id: string | null, fd: FormData): Promise<SaveState> {
  if (!(await isFinance())) return NO;
  const fields = ["name", "legal_name", "rnc", "address", "phone", "email", "manager_name", "manager_id", "manager_phone", "manager_email", "credit_days"];
  const parsed = clientSchema.safeParse({
    ...Object.fromEntries(fields.map((f) => [f, text(fd, f)])),
    is_foreign: fd.has("is_foreign"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const table = (await createClient()).from("crm_accounts");
  const { data, error } = await (id ? table.update(parsed.data).eq("id", id) : table.insert(parsed.data))
    .select("id")
    .maybeSingle();
  if (error || !data) return FAILED;
  revalidatePath("/admin/crm", "layout");
  return saved(id ? "Cliente guardado" : "Cliente creado", data.id);
}

export async function saveClientPrices(accountId: string, fd: FormData): Promise<SaveState> {
  if (!(await isFinance())) return NO;
  const keep = [];
  const clear = [];
  for (const service_id of fd.getAll("service_id").map(String)) {
    const dop = price.safeParse(text(fd, `dop:${service_id}`));
    const usd = price.safeParse(text(fd, `usd:${service_id}`));
    if (!dop.success || !usd.success) return { error: "Revisa los montos: solo números." };
    if (dop.data === null && usd.data === null) clear.push(service_id);
    else keep.push({ account_id: accountId, service_id, price_dop: dop.data, price_usd: usd.data });
  }
  const table = (await createClient()).from("client_prices");
  if (keep.length) {
    const { error } = await table.upsert(keep);
    if (error) return FAILED;
  }
  if (clear.length) {
    const { error } = await table.delete().eq("account_id", accountId).in("service_id", clear);
    if (error) return FAILED;
  }
  return saved("Precios guardados");
}

export async function saveService(id: string | null, fd: FormData): Promise<SaveState> {
  if (!(await isFinance())) return NO;
  const parsed = serviceSchema.safeParse({
    name: text(fd, "name"),
    price_dop: text(fd, "price_dop"),
    price_usd: text(fd, "price_usd"),
    ledger_account_id: text(fd, "ledger_account_id"),
    taxable: fd.has("taxable"),
    active: !id || fd.has("active"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const table = (await createClient()).from("billing_services");
  const { data, error } = await (id ? table.update(parsed.data).eq("id", id) : table.insert(parsed.data))
    .select("id")
    .maybeSingle();
  if (error || !data) return FAILED;
  return saved(id ? "Servicio guardado" : "Servicio agregado");
}

export async function addLedgerAccount(fd: FormData): Promise<SaveState> {
  if (!(await isFinance())) return NO;
  const parsed = ledgerSchema.safeParse({ code: text(fd, "code"), name: text(fd, "name") });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { error } = await (await createClient()).from("ledger_accounts").insert(parsed.data);
  if (error?.code === "23505") return { error: `Ya hay una cuenta con el código ${parsed.data.code}.` };
  return error ? FAILED : saved("Cuenta agregada");
}

// El código no cambia: es lo que identifica la cuenta en los reportes.
export async function saveLedgerAccount(id: string, fd: FormData): Promise<SaveState> {
  if (!(await isFinance())) return NO;
  const name = text(fd, "name").trim();
  if (!name) return { error: "Escribe el nombre de la cuenta." };
  const { data, error } = await (await createClient())
    .from("ledger_accounts")
    .update({ name, active: fd.has("active") })
    .eq("id", id)
    .select("id")
    .maybeSingle();
  return error || !data ? FAILED : saved("Cuenta guardada");
}

// ---------------------------------------------------------------------------
// Facturas. Las reglas viven en la base (20261227180000_facturacion.sql); aquí
// solo se revisa lo que se escribió y se traduce el error.
// ---------------------------------------------------------------------------

type DbError = { code: string; message: string };
// P0001: mensaje escrito en la función para quien usa la pantalla.
function explain(error: DbError): SaveState {
  if (error.code === "P0001") return { error: error.message };
  if (error.code === "42501") return NO;
  console.error("[finanzas]", error.code, error.message);
  return FAILED;
}

export async function saveInvoice(id: string | null, draft: Draft): Promise<SaveState> {
  if (!(await isFinance())) return NO;
  const parsed = draftSchema.safeParse(draft);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { data, error } = await (await createClient()).rpc("save_invoice", { p_id: id, p: parsed.data });
  return error ? explain(error) : saved("Borrador guardado", data);
}

// Emite lo que se está viendo: guarda y emite. Si no se puede emitir, no se
// refresca la página, para que el motivo quede a la vista junto a lo escrito.
export async function issueInvoice(id: string, draft: Draft): Promise<SaveState> {
  if (!(await isFinance())) return NO;
  const parsed = draftSchema.safeParse(draft);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const db = await createClient();
  const save = await db.rpc("save_invoice", { p_id: id, p: parsed.data });
  if (save.error) return explain(save.error);
  const { error } = await db.rpc("issue_invoice", { p_id: id });
  return error ? explain(error) : saved("Factura emitida");
}

export async function deleteDraft(id: string): Promise<SaveState> {
  if (!(await isFinance())) return NO;
  const { data, error } = await (await createClient())
    .from("invoices").delete().eq("id", id).eq("status", "borrador").select("id");
  return error || !data?.length ? FAILED : saved("Borrador borrado");
}

export async function creditInvoice(id: string, fd: FormData): Promise<SaveState> {
  if (!(await isFinance())) return NO;
  const full = text(fd, "scope") === "total";
  const net = price.safeParse(text(fd, "net"));
  if (!full && (!net.success || !net.data)) return { error: "Escribe el monto sin ITBIS que vas a rebajar." };
  const { data, error } = await (await createClient()).rpc("credit_invoice", {
    p_invoice: id,
    p_net: full ? null : net.data!,
    p_reason: text(fd, "reason").slice(0, 90),
  });
  return error ? explain(error) : saved("Nota de crédito emitida", data);
}

export async function addPayment(id: string, fd: FormData): Promise<SaveState> {
  if (!(await isFinance())) return NO;
  const fields = ["paid_on", "amount", "withheld_isr", "withheld_itbis", "exchange_rate", "deposit_code", "reference"];
  const parsed = paymentSchema.safeParse(Object.fromEntries(fields.map((f) => [f, text(fd, f)])));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { error } = await (await createClient()).rpc("add_invoice_payment", { p_invoice: id, p: parsed.data });
  return error ? explain(error) : saved("Cobro registrado");
}

export async function voidPayment(id: string): Promise<SaveState> {
  if (!(await isFinance())) return NO;
  const { error } = await (await createClient()).rpc("void_invoice_payment", { p_id: id });
  return error ? explain(error) : saved("Cobro anulado");
}

export async function setNcf(id: string, fd: FormData): Promise<SaveState> {
  if (!(await isFinance())) return NO;
  const { error } = await (await createClient()).rpc("set_invoice_ncf", {
    p_id: id,
    p_ncf: text(fd, "ncf"),
    p_expires: text(fd, "ncf_expires") || null,
  });
  return error ? explain(error) : saved("Comprobante anotado");
}

export async function saveCompany(fd: FormData): Promise<SaveState> {
  if (!(await isFinance())) return NO;
  const fields = ["legal_name", "rnc", "address", "phone", "email", "payment_info"];
  const parsed = companySchema.safeParse(Object.fromEntries(fields.map((f) => [f, text(fd, f)])));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { data, error } = await (await createClient())
    .from("company_settings").update(parsed.data).eq("id", true).select("id");
  return error || !data?.length ? FAILED : saved("Datos guardados");
}
