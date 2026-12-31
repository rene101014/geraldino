import type { Estado, Linea, Pago, Venta } from "./tipos";

export const ESTADOS = ["Disponible", "Reservada", "Abonada", "Pagada"] as const;
export const ESTADOS_TAB = ["Disponible", "Reservado", "Abonado", "Pagado"] as const;
export const ESTADOS_BOL = ["Disponible", "Sin pagar", "Abonada", "Pagada"] as const;
export const METODOS = ["Efectivo", "Transferencia", "Tarjeta"] as const;
export const BANCOS = ["Banreservas", "Popular", "BHD", "Scotiabank", "Santa Cruz", "Qik"] as const;

// El banco viaja al inicio de la referencia ("Banco: Popular · 1234"): así sale
// también en Movimientos y en la copia, sin cambiar la base de datos.
export const conBanco = (banco: string, referencia: string) => {
  const b = banco.replaceAll("·", " ").trim();
  return b ? [`Banco: ${b}`, referencia.trim()].filter(Boolean).join(" · ") : referencia.trim();
};
export const bancoDe = (p: Pago) => /^Banco: ([^·]+)/.exec(p.referencia)?.[1].trim() ?? "";

export const dinero = (cents: number) =>
  "RD$" + (cents / 100).toLocaleString("en-US", {
    minimumFractionDigits: cents % 100 ? 2 : 0,
    maximumFractionDigits: 2,
  });

export const fechaHora = (iso: string) =>
  new Date(iso).toLocaleString("es-DO", {
    timeZone: "America/Santo_Domingo",
    dateStyle: "short",
    timeStyle: "medium",
  });

export const aCentavos = (texto: string) => Math.round(Number(texto || 0) * 100);

export const etiqueta = (v: Venta) => v.mesa_id ?? (v.boleta_no ? `Boleta ${v.boleta_no}` : `Taburete ${v.taburete_no}`);

export const nivel = (v?: Venta) =>
  !v ? 0 : v.pagado_cents === v.total_cents ? 3 : v.pagado_cents ? 2 : 1;

export const desglose = (lineas: Linea[]) =>
  lineas.map((l) => `${l.cantidad} × ${dinero(l.precio_cents)}`).join(" + ");

export function descargar(contenido: string, ext: "csv" | "json") {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([contenido], { type: ext === "csv" ? "text/csv" : "application/json" }),
  );
  a.download = `Cielo-${Date.now()}.${ext}`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}

export function generarCsv(e: Estado) {
  const validos = (v: Venta) => v.pagos.filter((p) => !p.anulado_en);
  const sumar = (pagos: Pago[], clave: (p: Pago) => string) => {
    const m = new Map<string, number>();
    pagos.forEach((p) => m.set(clave(p), (m.get(clave(p)) ?? 0) + p.monto_cents));
    m.delete("");
    return [...m];
  };
  // Con un solo pago basta el nombre; si se repartió, se indica cuánto en cada uno.
  const repartir = (v: Venta, clave: (p: Pago) => string) => {
    const partes = sumar(validos(v), clave);
    return partes.length === 1 && partes[0][1] === v.pagado_cents
      ? partes[0][0]
      : partes.map(([n, c]) => `${n} ${dinero(c)}`).join(" + ");
  };
  // Solo lo vendido: mesas en el orden del plano, luego taburetes y boletas.
  const ventas = [
    ...e.mesas.flatMap((m) => e.ventas.filter((v) => v.mesa_id === m.id)),
    ...e.ventas.filter((v) => v.taburete_no),
    ...e.ventas.filter((v) => v.boleta_no),
  ];
  const total = (f: (v: Venta) => number) => ventas.reduce((a, v) => a + f(v), 0) / 100;
  const pagos = ventas.flatMap(validos);
  const filas: unknown[][] = [
    ["Mesa", "Cliente", "Teléfono", "Personas", "Total RD$", "Pagado RD$", "Pendiente RD$", "Forma de pago", "Banco", "Notas"],
    ...ventas.map((v) => [
      etiqueta(v), v.nombre, v.telefono, v.personas, v.total_cents / 100, v.pagado_cents / 100,
      (v.total_cents - v.pagado_cents) / 100, repartir(v, (p) => p.metodo), repartir(v, bancoDe), v.nota,
    ]),
    ["TOTAL", "", "", ventas.reduce((a, v) => a + v.personas, 0), total((v) => v.total_cents),
      total((v) => v.pagado_cents), total((v) => v.total_cents - v.pagado_cents)],
    [],
    ["COBRADO POR FORMA DE PAGO"],
    ...sumar(pagos, (p) => p.metodo).map(([n, c]) => [n, c / 100]),
    [],
    ["COBRADO POR BANCO"],
    ...sumar(pagos, (p) => bancoDe(p) || (p.metodo === "Efectivo" ? "Efectivo sin depositar" : "Sin banco indicado"))
      .map(([n, c]) => [n, c / 100]),
  ];
  // El apóstrofo evita que Excel ejecute como fórmula un nombre como "=1+1".
  const celda = (x: unknown) =>
    `"${String(x ?? "").replace(/^(\s*[=+@-])/, "'$1").replaceAll('"', '""')}"`;
  return "\ufeff" + filas.map((f) => f.map(celda).join(",")).join("\r\n");
}
