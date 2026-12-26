import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { canUpload, clientOwners, getJobFor, isCamera, isEditor } from "@/lib/oficina/jobs";
import { loadJobDetails } from "@/lib/oficina/load";
import { markFinalsReady, markRawReady } from "@/app/oficina/actions";
import { ActionForm } from "@/components/oficina/action-form";
import { AcceptForm } from "@/components/oficina/accept-form";
import { ClientJob } from "@/components/oficina/client-job";
import { TargetSelect } from "@/components/oficina/target-select";
import { FileList, FolderLink, History, JobFacts, Section, StatusBadge } from "@/components/oficina/job-parts";
import { Uploader } from "@/components/oficina/uploader";
import { Textarea } from "@/components/ui/textarea";

export default async function OfficeJobPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await getJobFor((await params).id);
  if (!ctx) notFound();
  const { me, job } = ctx;
  if (me.role === "cliente" || me.role === "cliente_editor") return <ClientJob me={me} job={job} />;
  const d = await loadJobDetails(job.id);
  const owners = await clientOwners(job);
  const camera = isCamera(me, job);
  const editor = isEditor(me, job);

  return (
    <div className="space-y-6">
      <Link href="/oficina" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" aria-hidden /> Tus trabajos
      </Link>
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="font-heading text-2xl font-semibold tracking-tight">{job.title}</h1>
          <p className="text-muted-foreground">{job.client_name}</p>
        </div>
        <StatusBadge job={job} />
      </div>

      {me.role === "camarografo" && job.status === "solicitado" ? <AcceptForm job={job} /> : null}

      <JobFacts job={job} />

      <Section title="Referencias">
        <FileList files={d.refs} empty="Este trabajo no tiene referencias." canRemove={false} />
        <FolderLink id={job.refs_folder_id} label="Carpeta de referencias" />
      </Section>

      <Section title="Material">
        {camera && canUpload(me, job, "raw") ? (
          <>
            <p className="text-sm text-muted-foreground">
              Sube aquí o directo en la carpeta de Drive, que ya está compartida contigo. Para
              tarjetas pesadas, usa Drive.
            </p>
            <Uploader jobId={job.id} kind="raw" label="Subir material" />
          </>
        ) : null}
        <FolderLink id={job.raw_folder_id} label="Abrir carpeta de material en Drive" />
        {d.raw.length ? (
          <FileList files={d.raw} empty="" canRemove={camera && canUpload(me, job, "raw")} />
        ) : null}
        {camera && job.status === "programado" ? (
          <ActionForm action={markRawReady.bind(null, job.id)} submit="Material listo, enviar">
            <TargetSelect job={job} team={d.team} owners={owners} />
            <Textarea name="note" rows={2} aria-label="Nota" placeholder="Nota (opcional)" />
          </ActionForm>
        ) : null}
      </Section>

      {editor ? (
        <Section title="Archivos finales">
          {job.status === "programado" ? (
            <p className="text-sm text-muted-foreground">
              Todavía no hay material. Te llegará un correo cuando esté listo.
            </p>
          ) : null}
          {canUpload(me, job, "final") ? (
            <Uploader jobId={job.id} kind="final" label="Subir archivos finales" />
          ) : null}
          {job.status !== "programado" ? (
            <FileList files={d.finals} empty="Aún no has subido finales." canRemove={canUpload(me, job, "final")} />
          ) : null}
          {job.status === "en_edicion" ? (
            <ActionForm
              action={markFinalsReady.bind(null, job.id)}
              submit={job.requires_approval ? "Enviar para aprobación" : "Entregar al cliente"}
            >
              <Textarea name="note" rows={2} aria-label="Nota" placeholder="Nota (opcional)" />
            </ActionForm>
          ) : null}
        </Section>
      ) : null}

      <History events={d.events} names={d.names} />
    </div>
  );
}
