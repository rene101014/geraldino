import { NextResponse } from "next/server";
import { getJobFor } from "@/lib/oficina/jobs";
import { appMember, fail, jobDetail, noSession } from "@/lib/oficina/movil";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await appMember(request))) return noSession();
  const ctx = await getJobFor((await params).id);
  if (!ctx) return fail("Este trabajo ya no está disponible.", 404);
  return NextResponse.json(await jobDetail(ctx.me, ctx.job));
}
