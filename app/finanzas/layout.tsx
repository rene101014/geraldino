import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { signOut } from "@/app/admin/login/actions";
import { FinanceNav } from "@/components/finanzas/nav";
import { Button } from "@/components/ui/button";
import { Toaster } from "@/components/ui/sonner";
import { ADMIN_THEME } from "@/lib/admin/theme";
import { getMember } from "@/lib/auth/member";

export const metadata: Metadata = { title: "Finanzas", robots: { index: false, follow: false } };

export default async function FinanceLayout({ children }: { children: React.ReactNode }) {
  const me = await getMember();
  if (me?.role !== "admin" && me?.role !== "finanzas") redirect("/oficina");

  return (
    <div style={ADMIN_THEME} className="min-h-screen bg-background text-foreground">
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-5 py-3">
          <div>
            <p className="font-heading text-lg font-semibold tracking-tight">Finanzas</p>
            <p className="text-xs text-muted-foreground">{me.name}</p>
          </div>
          {me.role === "admin" ? (
            <Button asChild variant="ghost" size="sm"><Link href="/admin">Volver al panel</Link></Button>
          ) : (
            <form action={signOut}><Button type="submit" variant="ghost" size="sm">Salir</Button></form>
          )}
        </div>
        <FinanceNav />
      </header>
      <main className="mx-auto max-w-5xl px-5 py-8">{children}</main>
      <Toaster />
    </div>
  );
}
