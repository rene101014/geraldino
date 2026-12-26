import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { canUpload, clientOwners, getJobFor } from "@/lib/oficina/jobs";
import { loadJobDetails } from "@/lib/oficina/load";
import { getSiteUrl } from "@/lib/seo/site-url";
import { whatsappUrl } from "@/lib/oficina/shared";
import {
  addReference,
  approveJob,
  cancelJob,
  markFinalsReady,
  markRawReady,
  requestChanges,
  returnToCamera,
} from "@/app/oficina/actions";
import { ActionButton, ActionForm } from "@/components/oficina/action-form";
import { AcceptForm } from "@/components/oficina/accept-form";
import { TargetSelect } from "@/components/oficina/target-select";
import { JobForm } from "@/components/oficina/job-form";
import { FileList, FolderLink, History, JobFacts, Section, StatusBadge } from "@/components/oficina/job-parts";
import { Uploader } from "@/components/oficina/uploader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

export default async function AdminJobPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await getJobFor((await params).id);
  if (!ctx || ctx.me.role !== "admin") notFound();
  const { me, job } = ctx;
  const [d, accounts] = await Promise.all([
    loadJobDetails(job.id),
    (await createClient()).from("crm_accounts").select("id, name").order("name"),
  ]);
  const owners = await clientOwners(job);
  const open = canUpload(me, job, "final");
  const link = `${getSiteUrl()}/entrega/${job.delivery_token}`;
  const message = `Hola, ${job.client_name}. Tus archivos de "${job.title}" ya están listos. Puedes verlos y descargarlos aquí: ${link}`;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <Link href="/admin/oficina" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" aria-hidden /> Oficina
      </Link>
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="font-heading text-2xl font-semibold tracking-tight">{job.title}</h1>
          <p className="text-muted-foreground">{job.client_name}</p>
        </div>
        <StatusBadge job={job} />
      </div>

      {job.status === "solicitado" ? (
        <AcceptForm job={job} cameras={d.team.filter((m) => m.role === "camarografo" && m.active)} />
      ) : null}

      {job.status === "en_revision" ? (
        <Section title="Revisa los finales">
          <FileList files={d.finals} empty="No hay finales." canRemove={open} />
          <p className="text-sm text-muted-foreground">
            {job.client_email
              ? `Al aprobar, le llega un correo a ${job.client_email}.`
              : "El cliente no tiene correo. Al aprobar podrás mandárselo por WhatsApp."}
          </p>
          <ActionButton action={approveJob.bind(null, job.id)} label="Aprobar y entregar" confirm="Sí, entregar al cliente" />
          <ActionForm action={requestChanges.bind(null, job.id)} submit="Pedir cambios" variant="outline">
            <Textarea name="note" rows={3} aria-label="Cambios" placeholder="Qué hay que cambiar" required />
          </ActionForm>
        </Section>
      ) : null}

      {job.status === "entregado" ? (
        <Section title="Entrega al cliente">
          <div className="flex flex-wrap gap-2">
            <Button asChild>
              <a href={whatsappUrl(job.client_whatsapp, message)} target="_blank" rel="noopener noreferrer">
                Enviar por WhatsApp
              </a>
            </Button>
            <Button asChild variant="outline">
              <a href={link} target="_blank" rel="noopener noreferrer">Ver lo que ve el cliente</a>
            </Button>
          </div>
        </Section>
      ) : null}

      <JobFacts job={job} />

      <Section title="Referencias">
        <FileList files={d.refs} empty="Sin referencias todavía." canRemove={open} />
        {open ? (
          <>
            <ActionForm action={addReference.bind(null, job.id)} submit="Agregar enlace" variant="outline">
              <div className="grid gap-3 sm:grid-cols-2">
                <Input name="url" type="url" aria-label="Enlace" placeholder="https://…" required />
                <Input name="name" aria-label="Nombre" placeholder="Nombre (opcional)" />
              </div>
            </ActionForm>
            {job.refs_folder_id ? <Uploader jobId={job.id} kind="ref" label="Subir fotos o videos de referencia" /> : null}
          </>
        ) : null}
      </Section>

      <Section title="Material y finales">
        <div className="flex flex-wrap gap-x-6 gap-y-2">
          <FolderLink id={job.folder_id} label="Carpeta del trabajo" />
          <FolderLink id={job.raw_folder_id} label="Material" />
          <FolderLink id={job.finals_folder_id} label="Finales" />
        </div>
        {!job.finals_folder_id ? (
          <p className="text-sm text-destructive">
            Faltan las carpetas en Drive. Guarda el trabajo otra vez para crearlas.
          </p>
        ) : null}
        {d.finals.length && job.status !== "en_revision" ? (
          <FileList files={d.finals} empty="" canRemove={open} />
        ) : null}
        {open && job.finals_folder_id ? <Uploader jobId={job.id} kind="final" label="Subir finales tú mismo" /> : null}
        {job.status === "programado" ? (
          <ActionForm action={markRawReady.bind(null, job.id)} submit="Marcar material como listo" variant="outline">
            <TargetSelect job={job} team={d.team} owners={owners} />
          </ActionForm>
        ) : null}
        {job.status === "en_cliente" ? (
          <p className="text-sm text-muted-foreground">
            El material lo tiene el cliente
            {job.client_editor_id ? ` y se lo envió a ${d.names.get(job.client_editor_id)}` : ""}.
          </p>
        ) : null}
        {job.status === "en_edicion" || job.status === "en_cliente" ? (
          <ActionButton
            action={returnToCamera.bind(null, job.id)}
            label="Deshacer envío del material"
            confirm="Sí, deshacerlo"
            variant="ghost"
            size="sm"
          />
        ) : null}
        {job.status === "en_edicion" ? (
          <ActionForm action={markFinalsReady.bind(null, job.id)} submit="Marcar finales como listos" variant="outline" />
        ) : null}
      </Section>

      {open ? (
        <details className="rounded-xl border border-border bg-card p-5">
          <summary className="cursor-pointer font-heading text-lg font-semibold">Editar trabajo</summary>
          <div className="mt-5 space-y-6">
            <JobForm key={job.updated_at} job={job} accounts={accounts.data ?? []} team={d.team} />
            <ActionButton action={cancelJob.bind(null, job.id)} label={job.status === "solicitado" ? "Rechazar solicitud" : "Cancelar trabajo"} confirm="Sí, cancelarlo" variant="outline" />
          </div>
        </details>
      ) : null}

      <History events={d.events} names={d.names} />
    </div>
  );
}
