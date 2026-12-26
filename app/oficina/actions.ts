"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createServiceClient } from "@/lib/supabase/service";
import { getMember, type TeamMember } from "@/lib/auth/member";
import { folderHasFiles, trashFile } from "@/lib/google/drive-write";
import {
  canUpload,
  deliverJob,
  ensureJobFolders,
  getJobFor,
  isCamera,
  isEditor,
  logEvent,
  moveJob,
  newToken,
  notifyAdmins,
  notifyCamera,
  notifyEditor,
  syncJobAccess,
} from "@/lib/oficina/jobs";
import { createAccessLink, mailAccessLink } from "@/lib/oficina/access-link";
import type { FileKind, OfficeJob } from "@/lib/oficina/shared";
import { getSiteUrl } from "@/lib/seo/site-url";

export type ActionState = { error?: string; ok?: string; link?: string; jobId?: string };

const text = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
const orNull = (v: string) => v || null;

function refresh(id?: string) {
  revalidatePath("/oficina");
  revalidatePath("/admin/oficina");
  if (id) {
    revalidatePath(`/oficina/${id}`);
    revalidatePath(`/admin/oficina/${id}`);
  }
}

async function admin() {
  const me = await getMember();
  return me?.role === "admin" ? me : null;
}

const NO = { error: "No tienes permiso para hacer esto." };

// --- Camarógrafo y editor ---------------------------------------------------

export async function markRawReady(id: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await getJobFor(id);
  if (!ctx || !(ctx.me.role === "admin" || isCamera(ctx.me, ctx.job))) return NO;
  const { me, job } = ctx;
  try {
    if (!job.raw_folder_id || !(await folderHasFiles(job.raw_folder_id))) {
      return { error: "La carpeta de material está vacía. Sube los archivos primero." };
    }
    const moved = await moveJob(job, "programado", { status: "en_edicion" });
    if (!moved) return { error: "Este trabajo ya se había marcado como listo." };
    const note = text(fd, "note").slice(0, 2000);
    await logEvent(id, me.user_id, note ? `Material listo. ${note}` : "Material listo.");
    await notifyEditor(moved);
  } catch (e) {
    console.error("[oficina]", e);
    return { error: "No se pudo comprobar la carpeta en Drive. Intenta de nuevo." };
  }
  refresh(id);
  return { ok: "Listo. El editor ya fue avisado." };
}

export async function markFinalsReady(id: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await getJobFor(id);
  if (!ctx || !(ctx.me.role === "admin" || isEditor(ctx.me, ctx.job))) return NO;
  const { me, job } = ctx;
  if (job.status !== "en_edicion") return { error: "Este trabajo no está en edición." };
  const { count } = await createServiceClient()
    .from("office_files")
    .select("id", { count: "exact", head: true })
    .eq("job_id", id)
    .eq("kind", "final");
  if (!count) return { error: "Sube al menos un archivo final." };

  const note = text(fd, "note").slice(0, 2000);
  try {
    if (job.requires_approval) {
      const moved = await moveJob(job, "en_edicion", { status: "en_revision" });
      if (!moved) return { error: "Este trabajo ya se había enviado." };
      await logEvent(id, me.user_id, note ? `Finales listos. ${note}` : "Finales listos.");
      await notifyAdmins(moved, "Por aprobar", [
        `${me.name} subió los finales de ${job.client_name}. Al aprobar, le llegan al cliente.`,
        note,
      ]);
    } else {
      await logEvent(id, me.user_id, note ? `Finales listos. ${note}` : "Finales listos.");
      const done = await deliverJob(job, me.user_id);
      if (!done) return { error: "Este trabajo ya se había entregado." };
      await notifyAdmins(done, "Entregado", [`Los finales de ${job.client_name} ya se entregaron.`]);
    }
  } catch (e) {
    console.error("[oficina]", e);
    return { error: "Drive no respondió. Intenta de nuevo." };
  }
  refresh(id);
  return { ok: job.requires_approval ? "Enviado para aprobación." : "Entregado al cliente." };
}

export async function removeFile(id: string, fileId: string): Promise<ActionState> {
  const ctx = await getJobFor(id);
  if (!ctx) return NO;
  const db = createServiceClient();
  const { data: file } = await db
    .from("office_files")
    .select("*")
    .eq("id", fileId)
    .eq("job_id", id)
    .maybeSingle();
  if (!file) return { error: "Ese archivo ya no está." };
  if (!canUpload(ctx.me, ctx.job, file.kind as FileKind)) return NO;
  try {
    // A la papelera de Drive (recuperable 30 días), no borrado definitivo.
    if (file.drive_file_id) await trashFile(file.drive_file_id);
  } catch (e) {
    console.error("[oficina]", e);
    return { error: "Drive no pudo quitar el archivo." };
  }
  await db.from("office_files").delete().eq("id", file.id);
  await logEvent(id, ctx.me.user_id, `Quitó ${file.name}.`);
  refresh(id);
  return { ok: "Archivo quitado." };
}

// --- Administración ---------------------------------------------------------

const jobSchema = z.object({
  title: z.string().min(1, "Ponle un título al trabajo."),
  shoot_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Elige la fecha de grabación."),
  client_email: z.string().email("El correo del cliente no es válido.").or(z.literal("")),
});

async function readJob(fd: FormData) {
  const parsed = jobSchema.safeParse({
    title: text(fd, "title"),
    shoot_date: text(fd, "shoot_date"),
    client_email: text(fd, "client_email"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0].message } as const;

  const accountId = orNull(text(fd, "account_id"));
  let name = text(fd, "client_name");
  let email = parsed.data.client_email;
  let whatsapp = text(fd, "client_whatsapp");
  if (accountId) {
    // Lo que se deje vacío se completa con la ficha del CRM.
    const { data: a } = await createServiceClient()
      .from("crm_accounts")
      .select("name, email, whatsapp, phone")
      .eq("id", accountId)
      .maybeSingle();
    name ||= a?.name ?? "";
    email ||= a?.email ?? "";
    whatsapp ||= a?.whatsapp ?? a?.phone ?? "";
  }
  if (!name) return { error: "Elige un cliente o escribe su nombre." } as const;

  return {
    values: {
      title: parsed.data.title,
      shoot_date: parsed.data.shoot_date,
      account_id: accountId,
      client_name: name,
      client_email: orNull(email),
      client_whatsapp: orNull(whatsapp),
      shoot_time: orNull(text(fd, "shoot_time")),
      location: orNull(text(fd, "location")),
      brief: orNull(text(fd, "brief")),
      due_date: orNull(text(fd, "due_date")),
      camera_id: orNull(text(fd, "camera_id")),
      editor_id: orNull(text(fd, "editor_id")),
      requires_approval: fd.get("requires_approval") === "on",
    },
  } as const;
}

// Carpetas + permisos. Si Drive falla el trabajo ya existe; se reintenta.
async function setupDrive(job: OfficeJob, actorId: string): Promise<string | null> {
  try {
    const failed = await syncJobAccess(await ensureJobFolders(job));
    if (failed.length) {
      const msg = `Google no dejó compartir la carpeta con ${failed.join(", ")}. Debe ser una cuenta de Google.`;
      await logEvent(job.id, actorId, msg);
      return msg;
    }
    return null;
  } catch (e) {
    console.error("[oficina] carpetas:", e);
    return "El trabajo se guardó, pero no se pudieron preparar sus carpetas en Drive.";
  }
}

type JobValues = Extract<Awaited<ReturnType<typeof readJob>>, { values: unknown }>["values"];

async function createJob(values: JobValues, me: TeamMember, fd: FormData): Promise<ActionState> {
  const db = createServiceClient();
  const { data: job, error } = await db
    .from("office_jobs")
    .insert({ ...values, delivery_token: newToken() })
    .select("*")
    .single();
  if (error) return { error: "No se pudo crear el trabajo." };
  const refs = text(fd, "refs").split(/\s+/).filter((u) => /^https?:\/\//i.test(u));
  if (refs.length) {
    await db
      .from("office_files")
      .insert(refs.map((url) => ({ job_id: job.id, kind: "ref", url, name: url, uploaded_by: me.user_id })));
  }
  await logEvent(job.id, me.user_id, "Trabajo creado.");
  const warning = await setupDrive(job, me.user_id);
  if (job.camera_id && job.camera_id !== me.user_id) await notifyCamera(job);
  refresh(job.id);
  return { jobId: job.id, error: warning ?? undefined };
}

// Grabación creada por el propio camarógrafo. Lo sensible lo decide el
// servidor, no el formulario: queda a su nombre, siempre pasa por aprobación y
// el contacto del cliente sale del CRM.
export async function createOwnJob(_p: ActionState, fd: FormData): Promise<ActionState> {
  const me = await getMember();
  if (me?.role !== "camarografo") return NO;
  fd.delete("client_email");
  fd.delete("client_whatsapp");
  const parsed = await readJob(fd);
  if ("error" in parsed) return { error: parsed.error };

  const { data: editors } = await createServiceClient()
    .from("team_members")
    .select("user_id")
    .eq("role", "editor")
    .eq("active", true);
  const ids = (editors ?? []).map((e) => e.user_id);
  const chosen = parsed.values.editor_id;
  if (ids.length > 1 && !(chosen && ids.includes(chosen))) return { error: "Elige el editor." };

  return createJob(
    {
      ...parsed.values,
      camera_id: me.user_id,
      // Con un solo editor no hay nada que elegir. Sin editor, al marcar el
      // material como listo se le avisa a René para que asigne uno.
      editor_id: ids.length > 1 ? chosen : (ids[0] ?? null),
      requires_approval: true,
    },
    me,
    fd,
  );
}

export async function saveJob(id: string | null, _p: ActionState, fd: FormData): Promise<ActionState> {
  const me = await admin();
  if (!me) return NO;
  const parsed = await readJob(fd);
  if ("error" in parsed) return { error: parsed.error };
  const db = createServiceClient();

  if (!id) return createJob(parsed.values, me, fd);

  const { data: before } = await db.from("office_jobs").select("*").eq("id", id).maybeSingle();
  if (!before) return { error: "Ese trabajo ya no existe." };
  const { data: job, error } = await db
    .from("office_jobs")
    .update(parsed.values)
    .eq("id", id)
    .select("*")
    .single();
  if (error) return { error: "No se pudo guardar." };
  const warning = await setupDrive(job, me.user_id);
  if (job.status === "programado" && job.camera_id && job.camera_id !== before.camera_id) {
    await notifyCamera(job);
  }
  if (job.status === "en_edicion" && job.editor_id && job.editor_id !== before.editor_id) {
    await notifyEditor(job);
  }
  refresh(id);
  return warning ? { error: warning } : { ok: "Cambios guardados." };
}

export async function addReference(id: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const me = await admin();
  if (!me) return NO;
  const url = text(fd, "url");
  if (!/^https?:\/\//i.test(url)) return { error: "Pega un enlace que empiece con https://" };
  const { error } = await createServiceClient()
    .from("office_files")
    .insert({ job_id: id, kind: "ref", url, name: text(fd, "name") || url, uploaded_by: me.user_id });
  if (error) return { error: "No se pudo agregar." };
  refresh(id);
  return { ok: "Referencia agregada." };
}

export async function approveJob(id: string): Promise<ActionState> {
  const ctx = await getJobFor(id);
  if (!ctx || ctx.me.role !== "admin") return NO;
  if (ctx.job.status !== "en_revision") return { error: "Este trabajo no está por aprobar." };
  try {
    if (!(await deliverJob(ctx.job, ctx.me.user_id))) {
      return { error: "Este trabajo ya se había entregado." };
    }
  } catch (e) {
    console.error("[oficina]", e);
    return { error: "Drive no respondió. Intenta de nuevo." };
  }
  refresh(id);
  return { ok: "Aprobado y entregado." };
}

export async function requestChanges(id: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await getJobFor(id);
  if (!ctx || ctx.me.role !== "admin") return NO;
  const note = text(fd, "note").slice(0, 2000);
  if (!note) return { error: "Escribe qué hay que cambiar." };
  const moved = await moveJob(ctx.job, "en_revision", { status: "en_edicion" });
  if (!moved) return { error: "Este trabajo no está por aprobar." };
  await logEvent(id, ctx.me.user_id, `Cambios pedidos: ${note}`);
  await notifyEditor(moved, note);
  refresh(id);
  return { ok: "El editor ya fue avisado." };
}

export async function cancelJob(id: string): Promise<ActionState> {
  const ctx = await getJobFor(id);
  if (!ctx || ctx.me.role !== "admin") return NO;
  if (ctx.job.status === "entregado") return { error: "Ya se entregó." };
  const moved = await moveJob(ctx.job, ctx.job.status, { status: "cancelado" });
  if (!moved) return { error: "El trabajo cambió. Recarga la página." };
  await logEvent(id, ctx.me.user_id, "Trabajo cancelado.");
  refresh(id);
  return { ok: "Trabajo cancelado. Sus archivos siguen en Drive." };
}

// --- Equipo -----------------------------------------------------------------

const memberSchema = z.object({
  name: z.string().min(1, "Escribe el nombre."),
  email: z.string().email("Ese correo no es válido."),
  role: z.enum(["camarografo", "editor"], { message: "Elige el rol." }),
});

export async function addMember(_p: ActionState, fd: FormData): Promise<ActionState> {
  if (!(await admin())) return NO;
  const parsed = memberSchema.safeParse({
    name: text(fd, "name"),
    email: text(fd, "email").toLowerCase(),
    role: text(fd, "role"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const db = createServiceClient();

  const { data, error } = await db.auth.admin.createUser({
    email: parsed.data.email,
    email_confirm: true,
  });
  if (error || !data.user) {
    return { error: "No se pudo crear la cuenta. ¿Ese correo ya está en el equipo?" };
  }
  const { error: rowError } = await db.from("team_members").insert({
    ...parsed.data,
    user_id: data.user.id,
    whatsapp: orNull(text(fd, "whatsapp")),
  });
  if (rowError) {
    await db.auth.admin.deleteUser(data.user.id);
    return { error: "No se pudo agregar al equipo." };
  }
  const sent = await mailAccessLink(parsed.data, true).catch(() => false);
  revalidatePath("/admin/oficina/equipo");
  return sent
    ? { ok: `Listo. ${parsed.data.name} recibirá un correo para crear su clave.` }
    : { error: "Se agregó, pero el correo no salió. Usa «Enlace de acceso» y mándaselo." };
}

export async function memberLink(userId: string): Promise<ActionState> {
  if (!(await admin())) return NO;
  const { data: m } = await createServiceClient()
    .from("team_members")
    .select("email, active")
    .eq("user_id", userId)
    .maybeSingle();
  if (!m?.active) return { error: "Esa persona no está activa." };
  try {
    return { link: `${getSiteUrl()}${await createAccessLink(m.email)}` };
  } catch {
    return { error: "No se pudo crear el enlace." };
  }
}

export async function setMemberActive(userId: string, active: boolean): Promise<ActionState> {
  const me = await admin();
  if (!me || me.user_id === userId) return NO;
  const db = createServiceClient();
  await db.from("team_members").update({ active }).eq("user_id", userId);
  // Quitar (o devolver) también el acceso a las carpetas de Drive.
  const { data: jobs } = await db
    .from("office_jobs")
    .select("*")
    .or(`camera_id.eq.${userId},editor_id.eq.${userId}`)
    .not("raw_folder_id", "is", null);
  let failed = 0;
  for (const job of jobs ?? []) {
    try {
      await syncJobAccess(job);
    } catch (e) {
      console.error("[oficina]", e);
      failed++;
    }
  }
  revalidatePath("/admin/oficina/equipo");
  return failed
    ? { error: `Guardado, pero falló Drive en ${failed} carpeta(s). Revísalas a mano.` }
    : { ok: active ? "Acceso activado." : "Acceso quitado." };
}
