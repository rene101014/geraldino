"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const TABS = [
  ["/finanzas/facturas", "Facturas"],
  ["/finanzas/cobros", "Por cobrar"],
  ["/finanzas/clientes", "Clientes"],
  ["/finanzas/servicios", "Servicios y precios"],
  ["/finanzas/cotizaciones", "Cotizaciones"],
  ["/finanzas/diario", "Diario"],
  ["/finanzas/cuentas", "Cuentas contables"],
  ["/finanzas/empresa", "Nuestra empresa"],
] as const;

export function FinanceNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Finanzas" className="mx-auto flex max-w-5xl gap-1 overflow-x-auto px-4 pb-2">
      {TABS.map(([href, label]) => {
        const active = pathname.startsWith(href);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "shrink-0 rounded-md px-3 py-2 text-sm font-medium transition-colors",
              active ? "bg-primary text-primary-foreground" : "text-foreground/70 hover:bg-muted hover:text-foreground",
            )}
          >
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
