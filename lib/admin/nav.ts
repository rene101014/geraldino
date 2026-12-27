// Secciones del panel. La app de iOS recibe esta misma lista (/api/movil/yo),
// así que una sección nueva aparece en los dos sitios. `symbol` es su icono en
// iOS (SF Symbols).
export const ADMIN_NAV = [
  { href: "/admin", label: "Panel", symbol: "square.grid.2x2" },
  { href: "/admin/tema", label: "Tema", symbol: "paintpalette" },
  { href: "/admin/contenido", label: "Inicio y bio", symbol: "doc.text" },
  { href: "/admin/portafolio", label: "Portafolio", symbol: "photo.on.rectangle" },
  { href: "/admin/servicios", label: "Servicios", symbol: "briefcase" },
  { href: "/admin/oficina", label: "Oficina", symbol: "film" },
  { href: "/admin/crm", label: "CRM", symbol: "building.2" },
  { href: "/admin/cotizaciones", label: "Cotizaciones", symbol: "doc.plaintext" },
  { href: "/admin/clientes", label: "Logos", symbol: "person.2" },
  { href: "/admin/galerias", label: "Galerías", symbol: "camera" },
  { href: "/admin/leads", label: "Mensajes", symbol: "tray" },
  { href: "/admin/mailing", label: "Mailing", symbol: "envelope" },
] as const;

export type AdminHref = (typeof ADMIN_NAV)[number]["href"];

// La app se identifica así en el navegador que lleva dentro y trae su propio menú.
export const APP_USER_AGENT = "GeraldinoApp";
