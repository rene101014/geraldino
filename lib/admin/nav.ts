export const ADMIN_NAV = [
  { href: "/admin", label: "Panel" },
  { href: "/admin/tema", label: "Tema" },
  { href: "/admin/contenido", label: "Inicio y bio" },
  { href: "/admin/portafolio", label: "Portafolio" },
  { href: "/admin/servicios", label: "Servicios" },
  { href: "/admin/oficina", label: "Oficina" },
  { href: "/admin/crm", label: "CRM" },
  { href: "/admin/cotizaciones", label: "Cotizaciones" },
  { href: "/finanzas", label: "Finanzas" },
  { href: "/admin/clientes", label: "Logos" },
  { href: "/admin/galerias", label: "Galerías" },
  { href: "/admin/leads", label: "Mensajes" },
  { href: "/admin/mailing", label: "Mailing" },
  { href: "/admin/eventos/cielo", label: "Cielo" },
] as const;

export type AdminHref = (typeof ADMIN_NAV)[number]["href"];
