import { NextResponse } from "next/server";
import { z } from "zod";
import { createOwnJob, requestJob } from "@/app/oficina/actions";
import { listJobs } from "@/lib/oficina/load";
import { appMember, fail, jobCard, noSession, reply, toFormData } from "@/lib/oficina/movil";
import { NO_PERMISSION } from "@/lib/oficina/shared";

export async function GET(request: Request) {
  const me = await appMember(request);
  if (!me) return noSession();
  return NextResponse.json({ jobs: (await listJobs(me)).map(jobCard) });
}

const schema = z.object({
  title: z.string().max(300),
  shoot_date: z.iso.date("Elige la fecha de grabación."),
  shoot_time: z.string().max(50).optional(),
  location: z.string().max(500).optional(),
  brief: z.string().max(5000).optional(),
  refs: z.string().max(5000).optional(),
  account_id: z.uuid().optional(),
  client_name: z.string().max(300).optional(),
  editor_id: z.uuid().optional(),
  due_date: z.iso.date().optional(),
});

// El camarógrafo crea una grabación; el cliente solicita agenda.
export async function POST(request: Request) {
  const me = await appMember(request);
  if (!me) return noSession();
  const create = { camarografo: createOwnJob, cliente: requestJob }[me.role];
  if (!create) return fail(NO_PERMISSION, 403);
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail("Revisa los datos: falta alguno o no es válido.", 400);
  return reply(await create({}, toFormData(parsed.data)));
}
