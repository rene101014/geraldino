import { acceptRequest } from "@/app/oficina/actions";
import { ActionForm } from "@/components/oficina/action-form";
import { Field, selectClass } from "@/components/oficina/job-form";
import { Section } from "@/components/oficina/job-parts";
import { Input } from "@/components/ui/input";
import type { TeamMember } from "@/lib/auth/member";
import type { OfficeJob } from "@/lib/oficina/shared";

// Sin `cameras`, quien confirma es el propio camarógrafo.
export function AcceptForm({ job, cameras }: { job: OfficeJob; cameras?: TeamMember[] }) {
  return (
    <Section title="Confirmar solicitud">
      <ActionForm
        action={acceptRequest.bind(null, job.id)}
        submit={cameras ? "Confirmar grabación" : "Yo la grabo, confirmar"}
        className="space-y-4"
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="accept_date" label="Fecha">
            <Input id="accept_date" name="shoot_date" type="date" required defaultValue={job.shoot_date} />
          </Field>
          <Field id="accept_time" label="Hora">
            <Input id="accept_time" name="shoot_time" defaultValue={job.shoot_time ?? ""} />
          </Field>
          {cameras ? (
            <Field id="accept_camera" label="Camarógrafo">
              <select
                id="accept_camera"
                name="camera_id"
                required
                defaultValue={job.camera_id ?? (cameras.length === 1 ? cameras[0].user_id : "")}
                className={selectClass}
              >
                <option value="">Elige</option>
                {cameras.map((c) => <option key={c.user_id} value={c.user_id}>{c.name}</option>)}
              </select>
            </Field>
          ) : null}
        </div>
      </ActionForm>
    </Section>
  );
}
