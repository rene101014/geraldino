"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const GROUPS = [
  ["Ventas", [
    ["/finanzas/facturas", "Facturas"],
    ["/finanzas/cobros", "Por cobrar"],
    ["/finanzas/cotizaciones", "Cotizaciones"],
    ["/finanzas/clientes", "Clientes"],
    ["/finanzas/servicios", "Servicios y precios"],
  ]],
  ["Compras", [
    ["/finanzas/gastos", "Gastos"],
    ["/finanzas/pagos", "Por pagar"],
    ["/finanzas/suplidores", "Suplidores"],
    ["/finanzas/606", "Reporte 606"],
  ]],
  ["Contabilidad", [
    ["/finanzas/diario", "Diario"],
    ["/finanzas/cuentas", "Cuentas contables"],
    ["/finanzas/empresa", "Nuestra empresa"],
  ]],
] as const;

export function FinanceNav() {
  const pathname = usePathname();
  const current = GROUPS.find(([, tabs]) => tabs.some(([href]) => pathname.startsWith(href))) ?? GROUPS[0];
  return (
    <nav aria-label="Finanzas" className="mx-auto max-w-5xl px-4">
      <ul className="flex gap-1 pb-2">
        {GROUPS.map((group) => (
          <li key={group[0]}>
            <Link
              href={group[1][0][0]}
              aria-current={group === current ? "true" : undefined}
              className={cn(
                "block rounded-md px-3 py-2 text-sm font-medium transition-colors",
                group === current ? "bg-primary text-primary-foreground" : "text-foreground/70 hover:bg-muted hover:text-foreground",
              )}
            >
              {group[0]}
            </Link>
          </li>
        ))}
      </ul>
      <ul className="flex gap-5 overflow-x-auto px-3">
        {current[1].map(([href, label]) => {
          const active = pathname.startsWith(href);
          return (
            <li key={href} className="shrink-0">
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "block border-b-2 pb-2.5 pt-1 text-sm transition-colors",
                  active ? "border-primary font-medium" : "border-transparent text-muted-foreground hover:text-foreground",
                )}
              >
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
