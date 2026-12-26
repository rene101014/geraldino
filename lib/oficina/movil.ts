import { NextResponse } from "next/server";
import type { ActionState } from "@/app/oficina/actions";
import { bearer, getMember, type TeamMember } from "@/lib/auth/member";
import { canUpload, clientOwners } from "@/lib/oficina/jobs";
import { loadJobDetails } from "@/lib/oficina/load";
import {
  NO_PERMISSION,
  STATUS_LABELS,
  clientSeesRefs,
  isLate,
  whatsappUrl,
  type FileKind,
  type OfficeFile,
  type OfficeJob,
} from "@/lib/oficina/shared";
import { getSiteUrl } from "@/lib/seo/site-url";

// Contrato con la app de iOS (docs/api-movil.md). Aquí se arma a mano lo que
// sale: nunca se devuelve una fila completa, porque trae correos y tokens.

export const ACTIONS = [
  "confirmar",
  "material_listo",
  "finales_listos",
  "aprobar",
  "pedir_cambios",
  "deshacer_envio",
  "enviar_a_mi_editor",
  "cancelar",
  "quitar_archivo",
] as const;
type Action = (typeof ACTIONS)[number];

export const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

// Estas rutas son solo para la app: exigen la cabecera y no aceptan cookies.
export async function appMember(request: Request): Promise<TeamMember | null> {
  return bearer(request.headers.get("authorization")) ? getMember() : null;
}

export const noSession = () => fail("Tu sesión venció. Entra de nuevo.", 401);

export function toFormData(body: Record<string, unknown>): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries(body)) if (typeof v === "string") fd.set(k, v);
  return fd;
}

export function reply(r: ActionState) {
  if (r.error && !r.saved && !r.jobId) return fail(r.error, r.error === NO_PERMISSION ? 403 : 422);
  return NextResponse.json({
    ok: true,
    message: r.ok ?? null,
    warning: r.error ?? null,
    jobId: r.jobId ?? null,
  });
}

export const jobCard = (job: OfficeJob) => ({
  id: job.id,
  title: job.title,
  clientName: job.client_name,
  status: job.status,
  statusLabel: STATUS_LABELS[job.status] ?? job.status,
  shootDate: job.shoot_date,
  shootTime: job.shoot_time,
  location: job.location,
  dueDate: job.due_date,
  late: isLate(job),
});

const folder = (id: string | null) => (id ? `https://drive.google.com/drive/folders/${id}` : null);
const person = (m: TeamMember) => ({ id: m.user_id, name: m.name });

function actionsFor(me: TeamMember, job: OfficeJob): Action[] {
  const s = job.status;
  if (me.role === "admin") {
    if (s === "entregado" || s === "cancelado") return [];
    const by: Record<string, Action[]> = {
      solicitado: ["confirmar"],
      programado: ["material_listo"],
      en_edicion: ["finales_listos", "deshacer_envio"],
      en_cliente: ["deshacer_envio"],
      en_revision: ["aprobar", "pedir_cambios"],
    };
    return [...(by[s] ?? []), "cancelar"];
  }
  if (me.role === "camarografo") {
    return s === "solicitado" ? ["confirmar"] : s === "programado" ? ["material_listo"] : [];
  }
  if (me.role === "editor") return s === "en_edicion" ? ["finales_listos"] : [];
  if (me.role === "cliente") {
    return s === "solicitado" ? ["cancelar"] : s === "en_cliente" ? ["enviar_a_mi_editor"] : [];
  }
  return [];
}

// Llamar solo tras getJobFor(). Muestra a cada rol lo mismo que su página web.
export async function jobDetail(me: TeamMember, job: OfficeJob) {
  const d = await loadJobDetails(job.id);
  const admin = me.role === "admin";
  const client = me.role === "cliente" || me.role === "cliente_editor";
  const seesRefs = !client || clientSeesRefs(job);
  const seesRaw = !client;
  const seesFinals =
    admin ||
    (me.role === "editor" && job.status !== "programado") ||
    (me.role === "cliente" && job.status === "entregado");

  const upload = (["raw", "ref", "final"] as FileKind[]).filter(
    (k) =>
      canUpload(me, job, k) &&
      !!{ raw: job.raw_folder_id, ref: job.refs_folder_id, final: job.finals_folder_id }[k] &&
      (k !== "ref" || seesRefs),
  );
  const file = (f: OfficeFile) => ({
    id: f.id,
    name: f.name,
    url: f.url ?? `https://drive.google.com/file/d/${f.drive_file_id}/view`,
    mimeType: f.mime_type,
    size: f.size_bytes,
    canRemove:
      canUpload(me, job, f.kind as FileKind) &&
      (me.role !== "cliente" || f.uploaded_by === me.user_id),
  });

  const actions = actionsFor(me, job);
  const active = (role: string) => d.team.filter((m) => m.role === role && m.active);
  const delivery =
    job.status === "entregado" && (admin || me.role === "cliente")
      ? `${getSiteUrl()}/entrega/${job.delivery_token}`
      : null;

  return {
    ...jobCard(job),
    brief: !client || job.requested_by ? job.brief : null,
    actions,
    upload,
    folders: {
      raw: !client || job.status === "en_cliente" ? folder(job.raw_folder_id) : null,
      refs: seesRefs ? folder(job.refs_folder_id) : null,
      finals: admin ? folder(job.finals_folder_id) : null,
    },
    refs: seesRefs ? d.refs.map(file) : [],
    raw: seesRaw ? d.raw.map(file) : [],
    finals: seesFinals ? d.finals.map(file) : [],
    deliveryUrl: delivery,
    whatsappUrl:
      admin && delivery
        ? whatsappUrl(
            job.client_whatsapp,
            `Hola, ${job.client_name}. Tus archivos de "${job.title}" ya están listos. Puedes verlos y descargarlos aquí: ${delivery}`,
          )
        : null,
    // Opciones de los selectores que piden las acciones de arriba.
    editors: actions.includes("material_listo") ? active("editor").map(person) : [],
    editorId: client ? null : job.editor_id,
    clientOwners: actions.includes("material_listo")
      ? (await clientOwners(job)).map((o) => o.name)
      : [],
    cameras: admin && actions.includes("confirmar") ? active("camarografo").map(person) : [],
    myEditors: actions.includes("enviar_a_mi_editor")
      ? active("cliente_editor").filter((m) => m.account_id === me.account_id).map(person)
      : [],
    myEditorId: me.role === "cliente" ? job.client_editor_id : null,
    history: client
      ? []
      : d.events.map((e) => ({
          id: e.id,
          message: e.message,
          by: e.actor_id ? (d.names.get(e.actor_id) ?? "Equipo") : null,
          at: e.created_at,
        })),
  };
}
