import { ActionForm } from "@/components/oficina/action-form";
import { saveJob } from "@/app/oficina/actions";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { TeamMember } from "@/lib/auth/member";
import type { OfficeJob } from "@/lib/oficina/shared";

export const selectClass =
  "h-9 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring";

export function Field({ id, label, hint, children }: { id: string; label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

export function JobForm({
  job,
  accounts,
  team,
}: {
  job?: OfficeJob;
  accounts: { id: string; name: string }[];
  team: TeamMember[];
}) {
  const people = (role: string, current?: string | null) =>
    team.filter((m) => (m.role === role && m.active) || m.user_id === current);
  const text = (name: keyof OfficeJob, props: React.ComponentProps<typeof Input> = {}) => (
    <Input id={name} name={name} defaultValue={(job?.[name] as string | null) ?? ""} {...props} />
  );

  return (
    <ActionForm
      action={saveJob.bind(null, job?.id ?? null)}
      submit={job ? "Guardar cambios" : "Crear trabajo"}
      goToJob={job ? undefined : "/admin/oficina"}
      className="space-y-5"
    >
      <Field id="title" label="Trabajo">{text("title", { required: true, placeholder: "Reel de apertura" })}</Field>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field id="account_id" label="Cliente del CRM">
          <select id="account_id" name="account_id" defaultValue={job?.account_id ?? ""} className={selectClass}>
            <option value="">Sin ficha en el CRM</option>
            {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
        </Field>
        <Field id="client_name" label="Nombre del cliente" hint="Vacío: se usa el del CRM.">{text("client_name")}</Field>
        <Field id="client_email" label="Correo del cliente" hint="Aquí le llega la entrega.">{text("client_email", { type: "email" })}</Field>
        <Field id="client_whatsapp" label="WhatsApp del cliente">{text("client_whatsapp", { type: "tel" })}</Field>
        <Field id="shoot_date" label="Fecha de grabación">{text("shoot_date", { type: "date", required: true })}</Field>
        <Field id="shoot_time" label="Hora">{text("shoot_time", { placeholder: "3:00 p. m." })}</Field>
        <Field id="location" label="Lugar">{text("location")}</Field>
        <Field id="due_date" label="Fecha de entrega">{text("due_date", { type: "date" })}</Field>
        <Field id="camera_id" label="Camarógrafo">
          <select id="camera_id" name="camera_id" defaultValue={job?.camera_id ?? ""} className={selectClass}>
            <option value="">Sin asignar</option>
            {people("camarografo", job?.camera_id).map((m) => <option key={m.user_id} value={m.user_id}>{m.name}</option>)}
          </select>
        </Field>
        <Field id="editor_id" label="Editor">
          <select id="editor_id" name="editor_id" defaultValue={job?.editor_id ?? ""} className={selectClass}>
            <option value="">Sin asignar</option>
            {people("editor", job?.editor_id).map((m) => <option key={m.user_id} value={m.user_id}>{m.name}</option>)}
          </select>
        </Field>
      </div>
      <Field id="brief" label="Instrucciones" hint="Las ven el camarógrafo y el editor.">
        <Textarea id="brief" name="brief" rows={5} defaultValue={job?.brief ?? ""} />
      </Field>
      {!job ? (
        <Field id="refs" label="Enlaces de referencia" hint="Uno por línea.">
          <Textarea id="refs" name="refs" rows={3} placeholder="https://www.instagram.com/reel/…" />
        </Field>
      ) : null}
      <label className="flex items-start gap-3 text-sm">
        <input
          type="checkbox"
          name="requires_approval"
          defaultChecked={job?.requires_approval ?? true}
          className="mt-0.5 size-4 accent-primary"
        />
        <span>
          <span className="font-medium">Aprobar antes de entregar</span>
          <span className="block text-muted-foreground">
            Sin marcar, los finales le llegan al cliente en cuanto el editor termina.
          </span>
        </span>
      </label>
    </ActionForm>
  );
}
