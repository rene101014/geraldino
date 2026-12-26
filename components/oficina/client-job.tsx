import Link from "next/link";
import { ArrowLeft, Download } from "lucide-react";
import { cancelJob, sendToClientEditor } from "@/app/oficina/actions";
import { ActionButton, ActionForm } from "@/components/oficina/action-form";
import { Field, selectClass } from "@/components/oficina/job-form";
import { FileList, JobFacts, Section, StatusBadge } from "@/components/oficina/job-parts";
import { Uploader } from "@/components/oficina/uploader";
import { Button } from "@/components/ui/button";
import type { TeamMember } from "@/lib/auth/member";
import { canUpload } from "@/lib/oficina/jobs";
import { loadJobDetails } from "@/lib/oficina/load";
import { clientSeesRefs, type OfficeJob } from "@/lib/oficina/shared";

// Lo que ve un cliente o su editor. A propósito no muestra el historial, los
// finales sin aprobar ni las instrucciones internas del estudio.
export async function ClientJob({ me, job }: { me: TeamMember; job: OfficeJob }) {
  const d = await loadJobDetails(job.id);
  const owner = me.role === "cliente";
  const editors = d.team.filter(
    (m) => m.role === "cliente_editor" && m.active && m.account_id === me.account_id,
  );
  const canRef = clientSeesRefs(job) && canUpload(me, job, "ref");

  return (
    <div className="space-y-6">
      <Link href="/oficina" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" aria-hidden /> {owner ? "Tus trabajos" : "Material para editar"}
      </Link>
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="font-heading text-2xl font-semibold tracking-tight">{job.title}</h1>
          <p className="text-muted-foreground">{job.client_name}</p>
        </div>
        <StatusBadge job={job} />
      </div>

      {job.status === "en_cliente" ? (
        <Section title="Material">
          <Button asChild>
            <a href={`https://drive.google.com/drive/folders/${job.raw_folder_id}`} target="_blank" rel="noopener noreferrer">
              <Download className="size-4" aria-hidden /> Descargar material
            </a>
          </Button>
          <p className="text-sm text-muted-foreground">Se abre en Google Drive. Entra con {me.email}.</p>
        </Section>
      ) : null}

      {owner && job.status === "en_cliente" ? (
        <Section title="Enviar a tu editor">
          {job.client_editor_id ? (
            <p className="text-sm text-muted-foreground">
              Se lo enviaste a {d.names.get(job.client_editor_id) ?? "tu editor"}.
            </p>
          ) : null}
          {editors.length ? (
            <ActionForm action={sendToClientEditor.bind(null, job.id)} submit="Enviar material">
              <Field id="client_editor_id" label="Editor">
                <select
                  id="client_editor_id"
                  name="client_editor_id"
                  required
                  defaultValue={job.client_editor_id ?? (editors.length === 1 ? editors[0].user_id : "")}
                  className={selectClass}
                >
                  <option value="">Elige</option>
                  {editors.map((e) => <option key={e.user_id} value={e.user_id}>{e.name}</option>)}
                </select>
              </Field>
            </ActionForm>
          ) : (
            <p className="text-sm">
              <Link href="/oficina/equipo" className="font-medium text-primary hover:underline">Agrega a tu editor</Link>{" "}
              para enviarle el material desde aquí.
            </p>
          )}
        </Section>
      ) : null}

      {owner && job.status === "entregado" ? (
        <Section title="Tus archivos">
          <FileList files={d.finals} empty="Los archivos están en la página de entrega." canRemove={false} />
          <Button asChild><Link href={`/entrega/${job.delivery_token}`}>Ver y descargar todo</Link></Button>
        </Section>
      ) : null}

      <JobFacts job={job} showBrief={!!job.requested_by} />

      {clientSeesRefs(job) ? <Section title="Referencias">
        <FileList
          files={d.refs}
          empty="Sin referencias."
          canRemove={(f) => canRef && f.uploaded_by === me.user_id}
        />
        {canRef && job.refs_folder_id ? <Uploader jobId={job.id} kind="ref" label="Subir referencias" /> : null}
      </Section> : null}

      {owner && job.status === "solicitado" ? (
        <ActionButton action={cancelJob.bind(null, job.id)} label="Retirar solicitud" confirm="Sí, retirarla" variant="outline" />
      ) : null}
    </div>
  );
}
