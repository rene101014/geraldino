import { Field, selectClass } from "@/components/oficina/job-form";
import type { TeamMember } from "@/lib/auth/member";
import type { OfficeJob } from "@/lib/oficina/shared";

// A quién le llega el material: un editor nuestro o el cliente.
export function TargetSelect({
  job,
  team,
  owners,
}: {
  job: OfficeJob;
  team: TeamMember[];
  owners: TeamMember[];
}) {
  const editors = team.filter((m) => m.role === "editor" && m.active);
  const fallback = editors.some((e) => e.user_id === job.editor_id) ? job.editor_id! : "";
  return (
    <Field
      id="target"
      label="Enviar el material a"
      hint={
        owners.length
          ? "Un editor nuestro sube los finales aquí. Si se lo envías al cliente, él se encarga de editarlo."
          : "Este cliente no tiene usuario en la plataforma, así que solo puede ir a un editor nuestro."
      }
    >
      <select id="target" name="target" defaultValue={fallback} className={selectClass}>
        <option value="">Sin editor: que René lo asigne</option>
        {editors.map((e) => <option key={e.user_id} value={e.user_id}>{e.name} (editor nuestro)</option>)}
        {owners.length ? (
          <option value="cliente">{owners.map((o) => o.name).join(" y ")} (cliente)</option>
        ) : null}
      </select>
    </Field>
  );
}
