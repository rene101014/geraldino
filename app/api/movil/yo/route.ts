import { NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/service";
import { myAccounts } from "@/lib/oficina/jobs";
import { appMember, noSession } from "@/lib/oficina/movil";
import { ADMIN_NAV } from "@/lib/admin/nav";
import { ROLE_LABELS } from "@/lib/oficina/shared";

// Quién entró, y las opciones del formulario que su rol puede llenar.
export async function GET(request: Request) {
  const me = await appMember(request);
  if (!me) return noSession();
  const db = createServiceClient();
  const camera = me.role === "camarografo";
  const [accounts, editors] = await Promise.all([
    camera
      ? db.from("crm_accounts").select("id, name").order("name").then((r) => r.data ?? [])
      : myAccounts(me),
    camera
      ? db
          .from("team_members")
          .select("user_id, name")
          .eq("role", "editor")
          .eq("active", true)
          .order("name")
          .then((r) => r.data ?? [])
      : [],
  ]);
  return NextResponse.json({
    id: me.user_id,
    name: me.name,
    email: me.email,
    role: me.role,
    roleLabel: ROLE_LABELS[me.role] ?? me.role,
    accountId: me.account_id,
    canCreate: camera || me.role === "cliente",
    accounts,
    editors: editors.map((e) => ({ id: e.user_id, name: e.name })),
    panel:
      me.role === "admin"
        ? ADMIN_NAV.map((n) => ({ path: n.href, label: n.label, symbol: n.symbol }))
        : [],
  });
}
