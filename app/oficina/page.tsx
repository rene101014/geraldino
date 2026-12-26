import Link from "next/link";
import { Plus } from "lucide-react";
import { getMember } from "@/lib/auth/member";
import { createServiceClient } from "@/lib/supabase/service";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/oficina/job-parts";
import { formatDay, todayRD, type OfficeJob } from "@/lib/oficina/shared";

export default async function OfficePage() {
  const me = await getMember();
  if (!me || (me.role !== "camarografo" && me.role !== "editor")) {
    return <p className="text-muted-foreground">Tu espacio todavía no está listo.</p>;
  }
  const camera = me.role === "camarografo";
  const { data } = await createServiceClient()
    .from("office_jobs")
    .select("*")
    .eq(camera ? "camera_id" : "editor_id", me.user_id)
    .neq("status", "cancelado")
    .order("shoot_date", { ascending: true });
  const jobs = data ?? [];

  const mine = jobs.filter((j) => j.status === (camera ? "programado" : "en_edicion"));
  // Al editor le urge la fecha de entrega, no la de grabación.
  if (!camera) mine.sort((a, b) => (a.due_date ?? "9999").localeCompare(b.due_date ?? "9999"));
  const waiting = jobs.filter((j) => (camera ? false : j.status === "programado"));
  const done = jobs
    .filter((j) => !mine.includes(j) && !waiting.includes(j))
    .reverse()
    .slice(0, 20);

  const today = todayRD();
  const days = new Map<string, OfficeJob[]>();
  for (const j of mine) {
    const date = camera ? j.shoot_date : j.due_date;
    const key = !date ? "Sin fecha de entrega" : date === today ? "Hoy" : formatDay(date);
    days.set(key, [...(days.get(key) ?? []), j]);
  }

  return (
    <div className="space-y-10">
      <div>
        <div className="flex items-center justify-between gap-4">
          <h1 className="font-heading text-2xl font-semibold tracking-tight">
            {camera ? "Tus grabaciones" : "Para editar"}
          </h1>
          {camera ? (
            <Button asChild>
              <Link href="/oficina/nuevo"><Plus className="size-4" aria-hidden /> Nueva grabación</Link>
            </Button>
          ) : null}
        </div>
        {!mine.length ? (
          <p className="mt-3 text-muted-foreground">
            {camera
              ? "No tienes nada pendiente. Para subir material, crea una grabación."
              : "No tienes nada pendiente. Te llegará un correo cuando haya un trabajo."}
          </p>
        ) : null}
      </div>
      {[...days].map(([day, list]) => (
        <Group key={day} title={day} jobs={list} />
      ))}
      {waiting.length ? <Group title="Esperando material" jobs={waiting} /> : null}
      {done.length ? <Group title="Anteriores" jobs={done} /> : null}
    </div>
  );
}

function Group({ title, jobs }: { title: string; jobs: OfficeJob[] }) {
  return (
    <section>
      <h2 className="font-semibold first-letter:uppercase">{title}</h2>
      <ul className="mt-3 divide-y divide-border rounded-xl border border-border bg-card">
        {jobs.map((j) => (
          <li key={j.id}>
            <Link
              href={`/oficina/${j.id}`}
              className="flex items-center justify-between gap-4 px-4 py-4 hover:bg-muted"
            >
              <span className="min-w-0">
                <span className="block truncate font-medium">{j.title}</span>
                <span className="block truncate text-sm text-muted-foreground">
                  {[j.client_name, j.shoot_time, j.location].filter(Boolean).join(", ")}
                </span>
              </span>
              <StatusBadge job={j} />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
