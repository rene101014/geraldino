import { z } from "zod";
import {
  acceptRequest,
  approveJob,
  cancelJob,
  markFinalsReady,
  markRawReady,
  removeFile,
  requestChanges,
  returnToCamera,
  sendToClientEditor,
} from "@/app/oficina/actions";
import { getJobFor } from "@/lib/oficina/jobs";
import { ACTIONS, appMember, fail, noSession, reply, toFormData } from "@/lib/oficina/movil";

const schema = z.object({
  action: z.enum(ACTIONS),
  note: z.string().max(2000).optional(),
  target: z.union([z.literal("cliente"), z.literal(""), z.uuid()]).optional(),
  camera_id: z.uuid().optional(),
  shoot_date: z.iso.date().optional(),
  shoot_time: z.string().max(50).optional(),
  client_editor_id: z.uuid().optional(),
  file_id: z.uuid().optional(),
});

// Cada acción comprueba su propio permiso y estado: son las mismas de la web.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await appMember(request))) return noSession();
  const { id } = await params;
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail("Datos inválidos.", 400);
  if (!(await getJobFor(id))) return fail("Este trabajo ya no está disponible.", 404);

  const { action, ...fields } = parsed.data;
  const fd = toFormData(fields);
  switch (action) {
    case "confirmar":
      return reply(await acceptRequest(id, {}, fd));
    case "material_listo":
      return reply(await markRawReady(id, {}, fd));
    case "finales_listos":
      return reply(await markFinalsReady(id, {}, fd));
    case "aprobar":
      return reply(await approveJob(id));
    case "pedir_cambios":
      return reply(await requestChanges(id, {}, fd));
    case "deshacer_envio":
      return reply(await returnToCamera(id));
    case "enviar_a_mi_editor":
      return reply(await sendToClientEditor(id, {}, fd));
    case "cancelar":
      return reply(await cancelJob(id));
    case "quitar_archivo":
      if (!fields.file_id) return fail("Datos inválidos.", 400);
      return reply(await removeFile(id, fields.file_id));
  }
}
