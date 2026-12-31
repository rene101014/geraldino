export type Metodo = "Efectivo" | "Transferencia" | "Tarjeta" | "Otro";

export type Mesa = {
  id: string;
  zona: "Rooftop" | "Room";
  numero: number;
  precio_cents: number;
  version: number;
};

export type Pago = {
  id: string;
  monto_cents: number;
  metodo: Metodo;
  referencia: string;
  fecha: string;
  usuario: string;
  anulado_en: string | null;
  anulado_usuario: string | null;
  anulado_motivo: string | null;
};

export type Linea = { cantidad: number; precio_cents: number };

export type Venta = {
  id: string;
  mesa_id: string | null;
  taburete_no: number | null;
  boleta_no: number | null;
  nombre: string;
  telefono: string;
  nota: string;
  personas: number;
  dentro: number;
  version: number;
  base_cents: number;
  extra_cantidad: number;
  extra_precio_cents: number;
  total_cents: number;
  pagado_cents: number;
  lineas: Linea[];
  pagos: Pago[];
};

export type Movimiento = {
  id: number;
  fecha: string;
  etiqueta: string;
  nombre: string;
  accion: string;
  monto_cents: number;
  detalle: string;
  usuario: string;
};

export type Estado = {
  nombre: string;
  rev: number;
  mesas: Mesa[];
  ventas: Venta[];
  movimientos: Movimiento[];
};

type Fila = { id: string; nombre: string; total_cents: number; pagado_cents: number };
export type ResumenImportacion = {
  nuevas: Fila[];
  existentes: (Fila & { cambio: boolean })[];
  conflictos: (Fila & { ocupada_por: string })[];
  precios: number;
  movimientos: number;
  pagos: number;
  monto_cents: number;
};
