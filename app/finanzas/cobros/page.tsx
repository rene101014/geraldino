import { OwedList } from "@/components/finanzas/owed-list";
import { unwrap } from "@/lib/data/fetch-or-throw";
import { todayRD } from "@/lib/oficina/shared";
import { createClient } from "@/lib/supabase/server";

export default async function ReceivablesPage() {
  const db = await createClient();
  const open = unwrap(
    await db.from("invoices").select("*").eq("status", "emitida").gt("balance", 0).order("due_date").limit(1000),
    "lo que falta por cobrar",
  ) ?? [];
  return (
    <OwedList
      title="Por cobrar" intro="Te deben" empty="Nadie debe nada." href="/finanzas/facturas" today={todayRD()}
      items={open.map((i) => ({ ...i, who: i.account_id ?? i.client_name!, name: i.client_name!, label: i.ncf ?? i.number!, due: i.due_date! }))}
    />
  );
}
