import { createServiceClient } from "@/lib/supabase/service";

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
