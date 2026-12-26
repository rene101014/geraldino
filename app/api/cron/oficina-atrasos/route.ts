import { NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/service";
import { notifyAdmins } from "@/lib/oficina/jobs";
import { formatDay, isLate, todayRD } from "@/lib/oficina/shared";

export const dynamic = "force-dynamic";

// Cada mañana avisa a René solo de lo que va tarde. Puede llamarse más de una
// vez sin riesgo: late_alert_on reserva un único aviso por trabajo y día.
export async function GET() {
  const db = createServiceClient();
  const today = todayRD();
  const { data: jobs, error } = await db
    .from("office_jobs")
    .select("*")
    .in("status", ["programado", "en_edicion", "en_revision"]);
  if (error) return NextResponse.json({ ok: false }, { status: 500 });

  for (const job of (jobs ?? []).filter(isLate)) {
    const { data: claimed } = await db
      .from("office_jobs")
      .update({ late_alert_on: today })
      .eq("id", job.id)
      .or(`late_alert_on.is.null,late_alert_on.lt.${today}`)
      .select("id")
      .maybeSingle();
    if (!claimed) continue;
    await notifyAdmins(job, "Atrasado", [
      job.status === "programado"
        ? `Se grababa el ${formatDay(job.shoot_date)} y el material no está marcado como listo.`
        : `Se entregaba el ${formatDay(job.due_date!)} y sigue ${job.status === "en_edicion" ? "en edición" : "esperando tu aprobación"}.`,
    ]);
  }
  return NextResponse.json({ ok: true });
}
