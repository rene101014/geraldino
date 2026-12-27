"use server";

import { revalidatePath } from "next/cache";
import { isFinance } from "@/lib/auth/member";
import { price, clientSchema, ledgerSchema, serviceSchema } from "@/lib/finanzas/validation";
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
    if (!dop.success || !usd.success) return { error: "Revisa los precios: solo números." };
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
