import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getMember } from "@/lib/auth/member";
import { signOut } from "@/app/admin/login/actions";
import { Button } from "@/components/ui/button";
import { createServiceClient } from "@/lib/supabase/service";
import { ROLE_LABELS } from "@/lib/oficina/shared";

export const metadata: Metadata = {
  title: "Oficina",
  robots: { index: false, follow: false },
  manifest: "/oficina.webmanifest",
  appleWebApp: { capable: true, title: "Oficina", statusBarStyle: "black" },
};

export default async function OfficeLayout({ children }: { children: React.ReactNode }) {
  const me = await getMember();
  if (me?.role === "admin") redirect("/admin/oficina");
  if (me?.role === "finanzas") redirect("/finanzas");

  const { data: account } = me?.account_id
    ? await createServiceClient().from("crm_accounts").select("name").eq("id", me.account_id).maybeSingle()
    : { data: null };

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b border-border">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-5 py-4">
          <div>
            <Link href="/oficina" className="font-heading text-lg font-semibold tracking-tight">
              Geraldino
            </Link>
            {me ? (
              <p className="text-xs text-muted-foreground">
                {me.name}, {account?.name ?? ROLE_LABELS[me.role]?.toLowerCase()}
              </p>
            ) : null}
          </div>
          <form action={signOut}>
            <Button type="submit" variant="ghost" size="sm">Salir</Button>
          </form>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-5 py-8">
        {me ? children : <p>Tu cuenta no tiene acceso a la oficina. Habla con René.</p>}
      </main>
    </div>
  );
}
