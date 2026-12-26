import type { Database } from "@/types/database.types";

type Tables = Database["public"]["Tables"];
export type OfficeJob = Tables["office_jobs"]["Row"];
export type OfficeFile = Tables["office_files"]["Row"];
export type OfficeEvent = Tables["office_events"]["Row"];
export type FileKind = "raw" | "ref" | "final";

export const STATUS_LABELS: Record<string, string> = {
  solicitado: "Por confirmar",
  programado: "Por grabar",
  en_edicion: "En edición",
  en_cliente: "Material entregado",
  en_revision: "Por aprobar",
  entregado: "Entregado",
  cancelado: "Cancelado",
};

export const ROLE_LABELS: Record<string, string> = {
  admin: "Administrador",
  camarografo: "Camarógrafo",
  editor: "Editor",
  finanzas: "Finanzas",
  cliente: "Cliente",
  cliente_editor: "Editor del cliente",
};

export const NO_PERMISSION = "No tienes permiso para hacer esto.";

// Fecha de hoy (AAAA-MM-DD) en República Dominicana, no en UTC.
export function todayRD(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Santo_Domingo",
  }).format(new Date());
}

export function formatDay(date: string): string {
  return new Intl.DateTimeFormat("es-DO", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  }).format(new Date(`${date}T12:00:00Z`));
}

export function isLate(job: Pick<OfficeJob, "status" | "shoot_date" | "due_date">): boolean {
  const today = todayRD();
  if (job.status === "programado") return job.shoot_date < today;
  if (job.status === "en_edicion" || job.status === "en_revision") {
    return !!job.due_date && job.due_date < today;
  }
  return false;
}

// Las referencias son del cliente si él pidió el trabajo, o si ya le entregamos
// el material. En los demás casos pueden ser notas internas del estudio.
export function clientSeesRefs(job: Pick<OfficeJob, "status" | "requested_by">): boolean {
  return !!job.requested_by || job.status === "en_cliente";
}

// Teléfono a formato wa.me. En RD los números de 10 dígitos llevan el 1.
export function whatsappUrl(phone: string | null, text: string): string {
  const digits = (phone ?? "").replace(/\D/g, "");
  const full = digits.length === 10 ? `1${digits}` : digits;
  return `https://wa.me/${full}?text=${encodeURIComponent(text)}`;
}
