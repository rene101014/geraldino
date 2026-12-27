import { OwedList } from "@/components/finanzas/owed-list";
import { unwrap } from "@/lib/data/fetch-or-throw";
import { todayRD } from "@/lib/oficina/shared";
import { createClient } from "@/lib/supabase/server";

export default async function PayablesPage() {
  const db = await createClient();
  const open = unwrap(
    await db.from("expenses").select("*").gt("balance", 0).order("due_date").limit(1000),
    "lo que falta por pagar",
  ) ?? [];
  return (
    <OwedList
      title="Por pagar" intro="Debemos" empty="No debemos nada." href="/finanzas/gastos" today={todayRD()}
      items={open.map((e) => ({ ...e, who: e.supplier_id, name: e.supplier_name, label: e.description, due: e.due_date }))}
    />
  );
}
