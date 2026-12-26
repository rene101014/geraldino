import Link from "next/link";
import { Plus, Users } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { unwrap } from "@/lib/data/fetch-or-throw";
import { canWriteDrive } from "@/lib/google/oauth";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/oficina/job-parts";
import { STATUS_LABELS, formatDay } from "@/lib/oficina/shared";

export default async function AdminOfficePage() {
  const supabase = await createClient();
  const [jobsRes, teamRes, writable] = await Promise.all([
    supabase.from("office_jobs").select("*").order("shoot_date", { ascending: false }).limit(300),
    supabase.from("team_members").select("user_id, name"),
    canWriteDrive(),
  ]);
  const jobs = unwrap(jobsRes, "los trabajos") ?? [];
  const names = new Map((teamRes.data ?? []).map((m) => [m.user_id, m.name]));
  const groups = ["solicitado", "en_revision", "en_edicion", "programado", "en_cliente", "entregado", "cancelado"]
    .map((status) => ({ status, list: jobs.filter((j) => j.status === status) }))
    .filter((g) => g.list.length);

  return (
    <div className="mx-auto max-w-4xl space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-heading text-2xl font-semibold tracking-tight">Oficina</h1>
        <div className="flex gap-2">
          <Button asChild variant="outline"><Link href="/admin/oficina/equipo"><Users className="size-4" /> Equipo</Link></Button>
          <Button asChild><Link href="/admin/oficina/nuevo"><Plus className="size-4" /> Nuevo trabajo</Link></Button>
        </div>
      </div>

      {!writable ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-4 text-sm">
          <p>Falta un permiso de Google Drive para crear carpetas y subir archivos.</p>
          <Button asChild size="sm"><a href="/api/google/oauth/start">Dar permiso</a></Button>
        </div>
      ) : null}

      {!groups.length ? (
        <p className="text-muted-foreground">
          Agrega a tu camarógrafo y a tu editor en Equipo. Luego crea el primer trabajo.
        </p>
      ) : null}

      {groups.map(({ status, list }) => (
        <section key={status}>
          <h2 className="font-semibold">{STATUS_LABELS[status]}</h2>
          <ul className="mt-3 divide-y divide-border rounded-xl border border-border bg-card">
            {list.map((j) => (
              <li key={j.id}>
                <Link href={`/admin/oficina/${j.id}`} className="flex items-center justify-between gap-4 px-4 py-3.5 hover:bg-muted">
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{j.title}</span>
                    <span className="block truncate text-sm text-muted-foreground">
                      {[
                        j.client_name,
                        formatDay(j.shoot_date),
                        j.camera_id ? names.get(j.camera_id) : "sin camarógrafo",
                        j.editor_id ? names.get(j.editor_id) : "sin editor",
                      ].filter(Boolean).join(", ")}
                    </span>
                  </span>
                  <StatusBadge job={j} />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
