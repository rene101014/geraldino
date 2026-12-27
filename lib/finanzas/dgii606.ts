// Archivo 606 de la DGII. El orden de los 23 campos es el del instructivo de
// febrero de 2026; la forma del texto (encabezado, "|", CRLF, sin salto al
// final) es la que produce la herramienta de Excel de la DGII.

/** Una fila de `report_606`, ya en pesos. */
export type Purchase = {
  id: string; supplier: string; tax_id: string | null; type: string; ncf: string | null; modified: string | null;
  credit: boolean; issued: string; services: number; goods: number; tax: number; creditable: boolean;
  selective: number; other: number; tip: number; isr: number; itbis: number; isr_types: string[];
  withheld_on: string | null; paid_on: string | null; methods: string[]; credited: boolean; owed: boolean;
};

export type Problem = { id: string; supplier: string; message: string };

const ALLOWED = /^(B(0[1-4]|1[1-5]|17)\d{8}|E(3[1-4]|4[1-5]|47)\d{10})$/;
const day = (d: string | null) => d?.replace(/-/g, "") ?? "";
const money = (n: number) => n.toFixed(2);
const optional = (n: number) => (n ? money(n) : "");
const isTaxId = (v: string) => /^(\d{9}|\d{11})$/.test(v);

/** 01 efectivo, 02 banco, 03 tarjeta, 04 a crédito, 06 nota de crédito, 07 varias. */
function paymentForm(p: Purchase): string {
  if (p.credit) return "06";
  const forms = [...p.methods.map((m) => `0${m}`), ...(p.credited ? ["06"] : []), ...(p.owed ? ["04"] : [])];
  return forms.length > 1 ? "07" : (forms[0] ?? "04");
}

export function build606(rawRnc: string, month: string, all: Purchase[]) {
  const rnc = rawRnc.replace(/\D/g, "");
  const rows = all.filter((p): p is Purchase & { ncf: string } => !!p.ncf);
  const problems: Problem[] = [];
  const lines = rows.map((p) => {
    const kind = p.ncf.slice(1, 3);
    // Gastos menores y pagos al exterior van con nuestro propio RNC.
    const abroad = kind === "17" || kind === "47";
    const id = abroad || kind === "13" || kind === "43" ? rnc : (p.tax_id ?? "").replace(/\D/g, "");
    const bad = (message: string) => problems.push({ id: p.id, supplier: p.supplier, message });
    if (!ALLOWED.test(p.ncf)) bad(`El comprobante ${p.ncf} no es de los que acepta el 606.`);
    if (id !== rnc && !isTaxId(id)) bad("Falta un RNC o cédula válido del suplidor.");
    if (/^(03|04|33|34)$/.test(kind) && !p.modified) bad("La nota no dice qué comprobante modifica.");
    if (p.isr_types.length > 1) bad("Tiene retenciones de ISR de dos tipos en el mismo mes, y el 606 solo admite uno.");
    if (abroad && (p.tax || p.itbis || p.selective || p.other || p.tip)) bad("Un pago al exterior no lleva ITBIS, propina ni otros impuestos.");
    const cost = p.creditable ? 0 : p.tax;
    return [
      id,
      id.length > 9 ? "2" : "1",
      p.type,
      p.ncf,
      p.modified ?? "",
      day(p.issued),
      p.credit ? "" : day(p.withheld_on ?? p.paid_on),
      optional(p.services),
      optional(p.goods),
      money(p.services + p.goods),
      money(p.tax),
      optional(p.itbis),
      "", // ITBIS sujeto a proporcionalidad
      optional(cost),
      money(p.tax - cost),
      "", // ITBIS percibido: la DGII no lo ha habilitado
      p.isr ? `0${p.isr_types[0]}` : "",
      optional(p.isr),
      "", // ISR percibido: tampoco
      optional(p.selective),
      optional(p.other),
      optional(p.tip),
      paymentForm(p),
    ].join("|");
  });
  const period = month.replace("-", "");
  // Una nota de crédito resta. Lo de meses anteriores ya se contó en el suyo.
  const current = rows.filter((p) => p.issued.startsWith(month));
  const sum = (list: Purchase[], f: (p: Purchase) => number) => list.reduce((s, p) => s + (p.credit ? -f(p) : f(p)), 0);
  return {
    rncOk: isTaxId(rnc),
    fileName: `DGII_F_606_${rnc}_${period}.TXT`,
    content: [`606|${rnc}|${period}|${rows.length}`, ...lines].join("\r\n"),
    count: rows.length,
    problems,
    repeated: rows.length - current.length,
    withoutNcf: all.length - rows.length,
    totals: {
      billed: sum(current, (p) => p.services + p.goods),
      creditable: sum(current, (p) => (p.creditable ? p.tax : 0)),
      isr: sum(rows, (p) => p.isr),
      itbis: sum(rows, (p) => p.itbis),
    },
  };
}
