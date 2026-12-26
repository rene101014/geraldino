import { randomBytes } from "node:crypto";
import { createServiceClient } from "@/lib/supabase/service";
import { getMember, type TeamMember } from "@/lib/auth/member";
import {
  createFolder,
  ensureFolder,
  shareWithLink,
  syncFolderAccess,
} from "@/lib/google/drive-write";
import { sendNotice } from "@/lib/oficina/notify";
import type { Database } from "@/types/database.types";
import { clientSeesRefs, formatDay, type FileKind, type OfficeJob } from "@/lib/oficina/shared";

export const newToken = () => randomBytes(24).toString("base64url");

// Trabajo + quién lo pide. null si no existe o no le toca a esta persona:
// las tablas se leen con service_role, así que ESTA es la barrera de acceso.
export async function getJobFor(
  jobId: string,
): Promise<{ me: TeamMember; job: OfficeJob } | null> {
  const me = await getMember();
  if (!me || !/^[0-9a-f-]{36}$/i.test(jobId)) return null;
  const { data: job } = await createServiceClient()
    .from("office_jobs")
    .select("*")
    .eq("id", jobId)
    .maybeSingle();
  if (!job) return null;
  if (me.role === "admin") return { me, job };
  if (me.role === "cliente") return (await inMyAccount(me, job)) ? { me, job } : null;
  if (job.status === "cancelado") return null;
  const allowed =
    isCamera(me, job) ||
    isEditor(me, job) ||
    isClientEditor(me, job) ||
    // Las solicitudes sin confirmar las puede tomar cualquier camarógrafo.
    (me.role === "camarografo" && job.status === "solicitado");
  return allowed ? { me, job } : null;
}

// Cuentas del CRM que ve un cliente: la suya y, si es agencia, sus marcas.
export async function myAccounts(me: TeamMember): Promise<{ id: string; name: string }[]> {
  if (me.role !== "cliente" || !me.account_id) return [];
  const { data } = await createServiceClient()
    .from("crm_accounts")
    .select("id, name")
    .or(`id.eq.${me.account_id},parent_id.eq.${me.account_id}`)
    .order("name");
  return data ?? [];
}

async function inMyAccount(me: TeamMember, job: OfficeJob): Promise<boolean> {
  return !!job.account_id && (await myAccounts(me)).some((a) => a.id === job.account_id);
}

// Dueños con usuario en el portal para la cuenta de este trabajo (o su agencia).
export async function clientOwners(job: Pick<OfficeJob, "account_id">): Promise<TeamMember[]> {
  if (!job.account_id) return [];
  const db = createServiceClient();
  const { data: account } = await db
    .from("crm_accounts")
    .select("id, parent_id")
    .eq("id", job.account_id)
    .maybeSingle();
  if (!account) return [];
  const { data } = await db
    .from("team_members")
    .select("*")
    .eq("role", "cliente")
    .eq("active", true)
    .in("account_id", account.parent_id ? [account.id, account.parent_id] : [account.id]);
  return data ?? [];
}

export const isCamera = (me: TeamMember, job: OfficeJob) =>
  me.role === "camarografo" && job.camera_id === me.user_id;
export const isEditor = (me: TeamMember, job: OfficeJob) =>
  me.role === "editor" && job.editor_id === me.user_id;

// El editor del cliente solo ve el trabajo mientras el material es del cliente.
export const isClientEditor = (me: TeamMember, job: OfficeJob) =>
  me.role === "cliente_editor" &&
  job.client_editor_id === me.user_id &&
  job.status === "en_cliente";

export function canUpload(me: TeamMember, job: OfficeJob, kind: FileKind): boolean {
  const open = job.status !== "entregado" && job.status !== "cancelado";
  if (me.role === "admin") return open;
  if (kind === "raw") return isCamera(me, job) && (job.status === "programado" || job.status === "en_edicion" || job.status === "en_cliente");
  if (kind === "ref") {
    // getJobFor ya comprobó que el trabajo es de su cuenta.
    return me.role === "cliente" && (job.status === "solicitado" || job.status === "programado");
  }
  if (kind === "final") return isEditor(me, job) && job.status === "en_edicion";
  return false;
}

export function folderFor(job: OfficeJob, kind: FileKind): string | null {
  return { raw: job.raw_folder_id, ref: job.refs_folder_id, final: job.finals_folder_id }[kind];
}

export async function logEvent(jobId: string, actorId: string | null, message: string) {
  await createServiceClient()
    .from("office_events")
    .insert({ job_id: jobId, actor_id: actorId, message });
}

async function memberById(id: string | null): Promise<TeamMember | null> {
  if (!id) return null;
  const { data } = await createServiceClient()
    .from("team_members")
    .select("*")
    .eq("user_id", id)
    .eq("active", true)
    .maybeSingle();
  return data;
}

async function admins(): Promise<TeamMember[]> {
  const { data } = await createServiceClient()
    .from("team_members")
    .select("*")
    .eq("role", "admin")
    .eq("active", true);
  return data ?? [];
}

// Oficina Geraldino / Cliente / AAAA-MM-DD Título / 01, 02, 03
export async function ensureJobFolders(job: OfficeJob): Promise<OfficeJob> {
  if (job.finals_folder_id) return job;
  const root = await ensureFolder("root", "Oficina Geraldino");
  const client = await ensureFolder(
    `cliente-${job.account_id ?? job.client_name.toLowerCase().slice(0, 40)}`,
    job.client_name,
    root,
  );
  const folder = await ensureFolder(
    `trabajo-${job.id}`,
    `${job.shoot_date} ${job.title}`,
    client,
  );
  const [raw, refs, finals] = await Promise.all([
    createFolder("01 Material", folder),
    createFolder("02 Referencias", folder),
    createFolder("03 Finales", folder),
  ]);
  const { data, error } = await createServiceClient()
    .from("office_jobs")
    .update({
      folder_id: folder,
      raw_folder_id: raw,
      refs_folder_id: refs,
      finals_folder_id: finals,
    })
    .eq("id", job.id)
    .select("*")
    .single();
  if (error) throw new Error(error.message);
  return data;
}

// El camarógrafo escribe en Material y lo lee quien edita: nuestro editor o, si
// el material se le entregó al cliente, él y el editor que haya elegido.
export async function syncJobAccess(job: OfficeJob): Promise<string[]> {
  if (!job.raw_folder_id || !job.refs_folder_id) return [];
  const toClient = job.status === "en_cliente";
  const [cam, ed, owners] = await Promise.all([
    memberById(job.camera_id),
    memberById(toClient ? job.client_editor_id : job.editor_id),
    clientSeesRefs(job) ? clientOwners(job) : [],
  ]);
  const asReaders = (list: (TeamMember | null)[]) =>
    list.flatMap((m) => (m ? [{ email: m.email, role: "reader" as const }] : []));
  const failed = [
    ...(await syncFolderAccess(job.raw_folder_id, [
      ...(cam ? [{ email: cam.email, role: "writer" as const }] : []),
      ...asReaders(toClient ? [ed, ...owners] : [ed]),
    ])),
    ...(await syncFolderAccess(
      job.refs_folder_id,
      asReaders([cam, ed, ...owners]),
    )),
  ];
  return [...new Set(failed)];
}

async function notify(
  job: OfficeJob,
  people: (TeamMember | null)[],
  subject: string,
  lines: string[],
  label = "Abrir el trabajo",
) {
  for (const p of people) {
    if (!p) continue;
    const ok = await sendNotice({
      to: p.email,
      subject: `${subject}: ${job.title}`,
      lines: [`Hola, ${p.name}.`, ...lines],
      button: {
        label,
        path: p.role === "admin" ? `/admin/oficina/${job.id}` : `/oficina/${job.id}`,
      },
    });
    if (!ok) await logEvent(job.id, null, `No se pudo enviar el correo a ${p.name}.`);
  }
}

export async function notifyCamera(job: OfficeJob) {
  await notify(job, [await memberById(job.camera_id)], "Nuevo trabajo", [
    `${job.client_name}, ${formatDay(job.shoot_date)}${job.shoot_time ? `, ${job.shoot_time}` : ""}.`,
    job.location ? `Lugar: ${job.location}` : "",
    job.brief ?? "",
  ]);
}

export async function notifyEditor(job: OfficeJob, changes?: string) {
  const ed = await memberById(job.editor_id);
  if (!ed) {
    await notifyAdmins(job, "Falta asignar editor", [
      "El material ya está listo, pero este trabajo no tiene editor.",
    ]);
    return;
  }
  await notify(
    job,
    [ed],
    changes ? "Cambios pedidos" : "Material listo para editar",
    changes
      ? [changes]
      : [
          `El material de ${job.client_name} ya está en Drive, con las referencias.`,
          job.due_date ? `Entrega: ${formatDay(job.due_date)}.` : "",
        ],
  );
}

// Pedido nuevo: a René y a los camarógrafos, para que lo tome quien pueda.
export async function notifyRequest(job: OfficeJob, by: TeamMember) {
  const { data: cams } = await createServiceClient()
    .from("team_members")
    .select("*")
    .eq("role", "camarografo")
    .eq("active", true);
  await notify(job, [...(await admins()), ...(cams ?? [])], "Solicitud de agenda", [
    `${by.name} pide una grabación para ${job.client_name}: ${formatDay(job.shoot_date)}${job.shoot_time ? `, ${job.shoot_time}` : ""}.`,
    job.location ? `Lugar: ${job.location}` : "",
    job.brief ?? "",
  ]);
}

export async function notifyRequester(job: OfficeJob, subject: string, line: string) {
  await notify(job, [await memberById(job.requested_by)], subject, [line]);
}

export async function notifyClientRaw(job: OfficeJob, owners: TeamMember[], note: string) {
  await notify(job, owners, "Tu material ya está arriba", [
    `El material de ${job.client_name} ya está en la plataforma. Puedes descargarlo o enviárselo a tu editor desde ahí.`,
    note,
  ]);
}

export async function notifyClientEditor(job: OfficeJob, by: TeamMember) {
  await notify(job, [await memberById(job.client_editor_id)], "Material para editar", [
    `${by.name} te envió el material de ${job.client_name}. Entra para descargarlo.`,
  ]);
}

export async function notifyAdmins(job: OfficeJob, subject: string, lines: string[]) {
  await notify(job, await admins(), subject, lines);
}

// Cambia de estado solo si sigue en el esperado: dos clics no avisan dos veces.
export async function moveJob(
  job: OfficeJob,
  from: string,
  patch: Database["public"]["Tables"]["office_jobs"]["Update"] & { status: string },
): Promise<OfficeJob | null> {
  const { data } = await createServiceClient()
    .from("office_jobs")
    .update(patch)
    .eq("id", job.id)
    .eq("status", from)
    .select("*")
    .maybeSingle();
  return data;
}

export async function deliverJob(
  job: OfficeJob,
  actorId: string,
): Promise<OfficeJob | null> {
  if (!job.finals_folder_id) throw new Error("Este trabajo no tiene carpeta de finales.");
  await shareWithLink(job.finals_folder_id);
  const done = await moveJob(job, job.status, {
    status: "entregado",
    delivered_at: new Date().toISOString(),
  });
  if (!done) return null;
  await logEvent(job.id, actorId, "Entregado al cliente.");
  // Al correo del trabajo; si no tiene, a los usuarios del cliente en el portal.
  const recipients = done.client_email
    ? [done.client_email]
    : (await clientOwners(done)).map((m) => m.email);
  for (const to of recipients) {
    const ok = await sendNotice({
      to,
      subject: `Tus archivos están listos: ${done.title}`,
      lines: [
        `Hola, ${done.client_name}.`,
        `Ya puedes ver y descargar los archivos de "${done.title}".`,
      ],
      button: { label: "Ver mis archivos", path: `/entrega/${done.delivery_token}` },
    });
    await logEvent(
      job.id,
      null,
      // Sin la dirección: el historial lo leen el camarógrafo y el editor.
      ok ? "Correo enviado al cliente." : "No se pudo enviar el correo al cliente.",
    );
  }
  return done;
}
