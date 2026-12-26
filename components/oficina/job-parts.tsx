import { ExternalLink, Folder } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { ActionButton } from "@/components/oficina/action-form";
import { removeFile } from "@/app/oficina/actions";
import {
  STATUS_LABELS,
  formatDay,
  isLate,
  type OfficeEvent,
  type OfficeFile,
  type OfficeJob,
} from "@/lib/oficina/shared";

export function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-4 rounded-xl border border-border bg-card p-5">
      <h2 className="font-heading text-lg font-semibold">{title}</h2>
      {children}
    </section>
  );
}

export function StatusBadge({ job }: { job: OfficeJob }) {
  return (
    <span className="flex shrink-0 gap-1.5">
      {isLate(job) ? <Badge variant="destructive">Atrasado</Badge> : null}
      <Badge variant={job.status === "en_revision" ? "default" : "outline"}>
        {STATUS_LABELS[job.status]}
      </Badge>
    </span>
  );
}

export function JobFacts({ job, showBrief = true }: { job: OfficeJob; showBrief?: boolean }) {
  const facts = [
    ["Grabación", `${formatDay(job.shoot_date)}${job.shoot_time ? `, ${job.shoot_time}` : ""}`],
    ["Lugar", job.location],
    ["Entrega", job.due_date ? formatDay(job.due_date) : null],
  ].filter(([, v]) => v);
  return (
    <Section title="Detalles">
      <dl className="grid gap-3 text-sm sm:grid-cols-3">
        {facts.map(([k, v]) => (
          <div key={k}>
            <dt className="text-muted-foreground">{k}</dt>
            <dd className="mt-0.5 font-medium">{v}</dd>
          </div>
        ))}
      </dl>
      {showBrief && job.brief ? <p className="whitespace-pre-line text-sm leading-relaxed">{job.brief}</p> : null}
    </Section>
  );
}

export function FolderLink({ id, label }: { id: string | null; label: string }) {
  if (!id) return null;
  return (
    <a
      href={`https://drive.google.com/drive/folders/${id}`}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center gap-2 text-sm font-medium text-primary hover:underline"
    >
      <Folder className="size-4" aria-hidden />
      {label}
    </a>
  );
}

export function FileList({
  files,
  empty,
  canRemove,
}: {
  files: OfficeFile[];
  empty: string;
  canRemove: boolean | ((f: OfficeFile) => boolean);
}) {
  if (!files.length) return <p className="text-sm text-muted-foreground">{empty}</p>;
  return (
    <ul className="divide-y divide-border">
      {files.map((f) => (
        <li key={f.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
          <a
            href={f.url ?? `https://drive.google.com/file/d/${f.drive_file_id}/view`}
            target="_blank"
            rel="noopener noreferrer"
            className="flex min-w-0 items-center gap-2 hover:underline"
          >
            <ExternalLink className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
            <span className="truncate">{f.name}</span>
          </a>
          {(typeof canRemove === "function" ? canRemove(f) : canRemove) ? (
            <ActionButton
              action={removeFile.bind(null, f.job_id, f.id)}
              label="Quitar"
              confirm="¿Seguro?"
              variant="ghost"
              size="sm"
            />
          ) : null}
        </li>
      ))}
    </ul>
  );
}

export function History({ events, names }: { events: OfficeEvent[]; names: Map<string, string> }) {
  const when = new Intl.DateTimeFormat("es-DO", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "America/Santo_Domingo",
  });
  return (
    <Section title="Historial">
      <ul className="space-y-3 text-sm">
        {events.map((e) => (
          <li key={e.id}>
            <p className="whitespace-pre-line">{e.message}</p>
            <p className="text-xs text-muted-foreground">
              {e.actor_id ? `${names.get(e.actor_id) ?? "Equipo"}, ` : ""}
              {when.format(new Date(e.created_at))}
            </p>
          </li>
        ))}
      </ul>
    </Section>
  );
}
