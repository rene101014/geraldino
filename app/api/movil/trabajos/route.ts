import { NextResponse } from "next/server";
import { createOwnJob, requestJob, saveJob } from "@/app/oficina/actions";
import { listJobs } from "@/lib/oficina/load";
import { appMember, fail, jobCard, jobInput, noSession, reply, toFormData } from "@/lib/oficina/movil";
import { NO_PERMISSION } from "@/lib/oficina/shared";
import { createServiceClient } from "@/lib/supabase/service";

export async function GET(request: Request) {
  const me = await appMember(request);
  if (!me) return noSession();
  const jobs = await listJobs(me);
  if (me.role !== "admin") return NextResponse.json({ jobs: jobs.map(jobCard) });
  const { data } = await createServiceClient().from("team_members").select("user_id, name");
  const names = new Map((data ?? []).map((m) => [m.user_id, m.name]));
  return NextResponse.json({
    jobs: jobs.map((j) => ({
      ...jobCard(j),
      camera: (j.camera_id && names.get(j.camera_id)) || null,
      editor: (j.editor_id && names.get(j.editor_id)) || null,
    })),
  });
}

// El administrador y el camarógrafo crean una grabación; el cliente solicita agenda.
export async function POST(request: Request) {
  const me = await appMember(request);
  if (!me) return noSession();
  const create = { admin: saveJob.bind(null, null), camarografo: createOwnJob, cliente: requestJob }[me.role];
  if (!create) return fail(NO_PERMISSION, 403);
  const parsed = jobInput.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail("Revisa los datos: falta alguno o no es válido.", 400);
  return reply(await create({}, toFormData(parsed.data)));
}
