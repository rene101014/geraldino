import { createServiceClient } from "@/lib/supabase/service";
import type { TeamMember } from "@/lib/auth/member";
import { myAccounts } from "@/lib/oficina/jobs";
import type { OfficeJob } from "@/lib/oficina/shared";

// Los trabajos que le tocan a esta persona. La web y la app usan esta misma
// lista, para que nadie vea en una lo que la otra le esconde.
export async function listJobs(me: TeamMember): Promise<OfficeJob[]> {
  const jobs = createServiceClient().from("office_jobs").select("*");
  const recent = { ascending: false };
  switch (me.role) {
    case "admin":
      return (await jobs.order("shoot_date", recent).limit(300)).data ?? [];
    case "cliente": {
      const ids = (await myAccounts(me)).map((a) => a.id);
      return (await jobs.in("account_id", ids).order("shoot_date", recent).limit(200)).data ?? [];
    }
    case "cliente_editor":
      return (
        (
          await jobs
            .eq("client_editor_id", me.user_id)
            .eq("status", "en_cliente")
            .order("shoot_date", recent)
        ).data ?? []
      );
    case "camarografo": {
      // Las suyas, más las solicitudes que puede tomar cualquiera.
      const { data } = await jobs
        .or(`camera_id.eq.${me.user_id},status.eq.solicitado`)
        .neq("status", "cancelado")
        .order("shoot_date");
      return data ?? [];
    }
    case "editor": {
      const { data } = await jobs
        .eq("editor_id", me.user_id)
        .not("status", "in", "(cancelado,solicitado)")
        .order("shoot_date");
      return data ?? [];
    }
    default:
      return [];
  }
}

// Archivos, historial y nombres de un trabajo. Llamar solo tras getJobFor().
export async function loadJobDetails(jobId: string) {
  const db = createServiceClient();
  const [files, events, members] = await Promise.all([
    db.from("office_files").select("*").eq("job_id", jobId).order("created_at"),
    db
      .from("office_events")
      .select("*")
      .eq("job_id", jobId)
      .order("created_at", { ascending: false })
      .limit(100),
    db.from("team_members").select("*").order("name"),
  ]);
  const all = files.data ?? [];
  const team = members.data ?? [];
  return {
    raw: all.filter((f) => f.kind === "raw"),
    refs: all.filter((f) => f.kind === "ref"),
    finals: all.filter((f) => f.kind === "final"),
    events: events.data ?? [],
    team,
    names: new Map(team.map((m) => [m.user_id, m.name])),
  };
}
