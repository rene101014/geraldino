"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  Palette,
  FileText,
  Images,
  Users,
  Briefcase,
  Inbox,
  Mail,
  Camera,
  Building2,
  ReceiptText,
  Landmark,
  Clapperboard,
  Wine,
  LogOut,
  type LucideIcon,
} from "lucide-react";
import { signOut } from "@/app/admin/login/actions";
import { ADMIN_NAV, type AdminHref } from "@/lib/admin/nav";
import { cn } from "@/lib/utils";

const ICONS: Record<AdminHref, LucideIcon> = {
  "/admin": LayoutDashboard,
  "/admin/tema": Palette,
  "/admin/contenido": FileText,
  "/admin/portafolio": Images,
  "/admin/servicios": Briefcase,
  "/admin/oficina": Clapperboard,
  "/admin/crm": Building2,
  "/admin/cotizaciones": ReceiptText,
  "/finanzas": Landmark,
  "/admin/clientes": Users,
  "/admin/galerias": Camera,
  "/admin/leads": Inbox,
  "/admin/mailing": Mail,
  "/admin/eventos/cielo": Wine,
};

export function AdminSidebar() {
  const pathname = usePathname();

  return (
    <aside className="flex shrink-0 flex-col border-border bg-card max-md:sticky max-md:top-0 max-md:z-40 max-md:border-b md:w-64 md:border-r">
      <div className="border-b border-border px-6 py-5 max-md:hidden">
        <Link href="/admin" className="font-heading text-lg font-semibold tracking-tight">
          Geraldino
        </Link>
        <p className="text-xs text-muted-foreground">Panel de administración</p>
      </div>

      <nav className="flex gap-1 overflow-x-auto p-2 md:flex-1 md:flex-col md:px-3 md:py-4">
        {ADMIN_NAV.map((item) => {
          const active = item.href === "/admin"
            ? pathname === item.href
            : pathname.startsWith(item.href);
          const Icon = ICONS[item.href];
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "flex shrink-0 items-center gap-2 rounded-md px-3 py-2 text-sm font-medium transition-colors md:gap-3",
                active
                  ? "bg-primary text-primary-foreground"
                  : "text-foreground/70 hover:bg-muted hover:text-foreground",
              )}
            >
              <Icon className="size-4" />
              {item.label}
            </Link>
          );
        })}
      </nav>

      <div className="border-t border-border p-3 max-md:hidden">
        <form action={signOut}>
          <button
            type="submit"
            className="flex w-full items-center gap-3 rounded-md px-3 py-2 text-sm font-medium text-foreground/70 transition-colors hover:bg-muted hover:text-foreground"
          >
            <LogOut className="size-4" />
            Cerrar sesión
          </button>
        </form>
      </div>
    </aside>
  );
}
