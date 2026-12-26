import Link from "next/link";
import { CalendarPlus, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { JobGroup } from "@/components/oficina/job-group";
import { createServiceClient } from "@/lib/supabase/service";
import { myAccounts } from "@/lib/oficina/jobs";
import type { TeamMember } from "@/lib/auth/member";

export async function ClientHome({ me }: { me: TeamMember }) {
  const accounts = await myAccounts(me);
  const { data } = await createServiceClient()
    .from("office_jobs")
    .select("*")
    .in("account_id", accounts.map((a) => a.id))
    .order("shoot_date", { ascending: false })
    .limit(200);
  const jobs = data ?? [];
  const groups = [
    { title: "Material listo para ti", list: jobs.filter((j) => j.status === "en_cliente") },
    { title: "Solicitudes por confirmar", list: jobs.filter((j) => j.status === "solicitado").reverse() },
    { title: "Próximas grabaciones", list: jobs.filter((j) => j.status === "programado").reverse() },
    { title: "En proceso", list: jobs.filter((j) => j.status === "en_edicion" || j.status === "en_revision") },
    { title: "Entregados", list: jobs.filter((j) => j.status === "entregado") },
    { title: "Cancelados", list: jobs.filter((j) => j.status === "cancelado").slice(0, 5) },
  ].filter((g) => g.list.length);

  return (
    <div className="space-y-10">
      <div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="font-heading text-2xl font-semibold tracking-tight">Tus trabajos</h1>
          <div className="flex gap-2">
            <Button asChild variant="outline"><Link href="/oficina/equipo"><Users className="size-4" aria-hidden /> Tu equipo</Link></Button>
            <Button asChild><Link href="/oficina/nuevo"><CalendarPlus className="size-4" aria-hidden /> Solicitar agenda</Link></Button>
          </div>
        </div>
        {!groups.length ? (
          <p className="mt-3 text-muted-foreground">Todavía no hay trabajos. Solicita agenda para el primero.</p>
        ) : null}
      </div>
      {groups.map((g) => <JobGroup key={g.title} title={g.title} jobs={g.list} showDate />)}
    </div>
  );
}

export async function ClientEditorHome({ me }: { me: TeamMember }) {
  const { data } = await createServiceClient()
    .from("office_jobs")
    .select("*")
    .eq("client_editor_id", me.user_id)
    .eq("status", "en_cliente")
    .order("shoot_date", { ascending: false });
  return (
    <div className="space-y-8">
      <h1 className="font-heading text-2xl font-semibold tracking-tight">Material para editar</h1>
      {data?.length ? (
        <JobGroup title="Para descargar" jobs={data} showDate />
      ) : (
        <p className="text-muted-foreground">Nada por ahora. Te llegará un correo cuando te envíen material.</p>
      )}
    </div>
  );
}
