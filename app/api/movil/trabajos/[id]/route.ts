import { NextResponse } from "next/server";
import { getJobFor } from "@/lib/oficina/jobs";
import { saveJob } from "@/app/oficina/actions";
import { appMember, fail, jobDetail, jobInput, noSession, reply, toFormData } from "@/lib/oficina/movil";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await appMember(request))) return noSession();
  const ctx = await getJobFor((await params).id);
  if (!ctx) return fail("Este trabajo ya no está disponible.", 404);
  return NextResponse.json(await jobDetail(ctx.me, ctx.job));
}

// Editar un trabajo. saveJob() comprueba que sea el administrador.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await appMember(request))) return noSession();
  const { id } = await params;
  if (!(await getJobFor(id))) return fail("Este trabajo ya no está disponible.", 404);
  const parsed = jobInput.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail("Revisa los datos: falta alguno o no es válido.", 400);
  return reply(await saveJob(id, {}, toFormData(parsed.data)));
}
