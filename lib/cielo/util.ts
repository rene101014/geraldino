import type { Estado, Linea, Venta } from "./tipos";

export const ESTADOS = ["Disponible", "Reservada", "Abonada", "Pagada"] as const;
export const ESTADOS_TAB = ["Disponible", "Reservado", "Abonado", "Pagado"] as const;
export const ESTADOS_BOL = ["Disponible", "Sin pagar", "Abonada", "Pagada"] as const;
export const METODOS = ["Efectivo", "Transferencia", "Tarjeta"] as const;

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
  const encabezado = [
    "Mesa, taburete o boleta", "Estado", "Cliente", "Teléfono", "Personas", "Dentro",
    "Cantidad (taburetes o boletas)", "Desglose", "Precio total RD$", "Extras anteriores",
    "Precio extra RD$", "Subtotal extras RD$", "Total reserva RD$", "Cobrado RD$",
    "Saldo RD$", "Notas", "Pagos y métodos",
  ];
  const fila = (id: string, precio: number, v?: Venta) => [
    id, ESTADOS[nivel(v)], v?.nombre, v?.telefono, v?.personas, v?.dentro,
    v && !v.mesa_id ? v.personas : 0, v && !v.mesa_id ? desglose(v.lineas) : "",
    (v?.base_cents ?? precio) / 100, v?.extra_cantidad ?? 0, (v?.extra_precio_cents ?? 0) / 100,
    v ? (v.extra_cantidad * v.extra_precio_cents) / 100 : 0, v ? v.total_cents / 100 : 0,
    v ? v.pagado_cents / 100 : 0, v ? (v.total_cents - v.pagado_cents) / 100 : 0, v?.nota,
    v?.pagos
      .filter((p) => !p.anulado_en)
      .map((p) => `${p.metodo} ${p.referencia} ${dinero(p.monto_cents)} (${p.usuario}, ${fechaHora(p.fecha)})`)
      .join(" | "),
  ];
  const filas = [
    encabezado,
    ...e.mesas.map((m) => fila(m.id, m.precio_cents, e.ventas.find((v) => v.mesa_id === m.id))),
    ...e.ventas.filter((v) => !v.mesa_id).map((v) => fila(etiqueta(v), 0, v)),
  ];
  // El apóstrofo evita que Excel ejecute como fórmula un nombre como "=1+1".
  const celda = (x: unknown) =>
    `"${String(x ?? "").replace(/^(\s*[=+@-])/, "'$1").replaceAll('"', '""')}"`;
  return "\ufeff" + filas.map((f) => f.map(celda).join(",")).join("\r\n");
}
