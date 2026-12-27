import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { unwrap } from "@/lib/data/fetch-or-throw";
import { addMember, memberLink, setMemberActive } from "@/app/oficina/actions";
import { ActionButton, ActionForm } from "@/components/oficina/action-form";
import { selectClass } from "@/components/oficina/job-form";
import { Section } from "@/components/oficina/job-parts";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ROLE_LABELS } from "@/lib/oficina/shared";

export default async function TeamPage() {
  const supabase = await createClient();
  const { data: accounts } = await supabase.from("crm_accounts").select("id, name").order("name");
  const accountNames = new Map((accounts ?? []).map((a) => [a.id, a.name]));
  const team = unwrap(await supabase.from("team_members").select("*").order("created_at"), "el equipo") ?? [];

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <Link href="/admin/oficina" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" aria-hidden /> Oficina
      </Link>
      <h1 className="font-heading text-2xl font-semibold tracking-tight">Equipo</h1>

      <ul className="divide-y divide-border rounded-xl border border-border bg-card">
        {team.map((m) => (
          <li key={m.user_id} className="space-y-3 p-4">
            <div>
              <p className="font-medium">
                {m.name}
                {m.active ? "" : " (sin acceso)"}
              </p>
              <p className="text-sm text-muted-foreground">{ROLE_LABELS[m.role]}
                {m.account_id ? ` (${accountNames.get(m.account_id)})` : ""}, {m.email}</p>
            </div>
            {m.role !== "admin" ? (
              <div className="flex flex-wrap items-start gap-2">
                {m.active ? <ActionButton action={memberLink.bind(null, m.user_id)} label="Enlace de acceso" variant="outline" size="sm" /> : null}
                <ActionButton
                  action={setMemberActive.bind(null, m.user_id, !m.active)}
                  label={m.active ? "Quitar acceso" : "Devolver acceso"}
                  confirm={m.active ? "Sí, quitarlo" : undefined}
                  variant="ghost"
                  size="sm"
                />
              </div>
            ) : null}
          </li>
        ))}
      </ul>

      <Section title="Agregar a alguien">
        <ActionForm action={addMember} submit="Agregar al equipo" className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="name">Nombre</Label>
            <Input id="name" name="name" required />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="email">Correo de Google</Label>
            <Input id="email" name="email" type="email" required />
            <p className="text-xs text-muted-foreground">El mismo que usa en Drive: ahí se le comparten las carpetas.</p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="whatsapp">WhatsApp (opcional)</Label>
            <Input id="whatsapp" name="whatsapp" type="tel" />
          </div>
          <fieldset className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
            <legend className="mb-2 font-medium">Rol</legend>
            <label className="flex items-center gap-2"><input type="radio" name="role" value="camarografo" required className="accent-primary" /> Camarógrafo</label>
            <label className="flex items-center gap-2"><input type="radio" name="role" value="editor" className="accent-primary" /> Editor</label>
            <label className="flex items-center gap-2"><input type="radio" name="role" value="finanzas" className="accent-primary" /> Finanzas</label>
            <label className="flex items-center gap-2"><input type="radio" name="role" value="cliente" className="accent-primary" /> Cliente</label>
            <label className="flex items-center gap-2"><input type="radio" name="role" value="cliente_editor" className="accent-primary" /> Editor de un cliente</label>
          </fieldset>
          <div className="space-y-1.5">
            <Label htmlFor="account_id">Cuenta del CRM (solo clientes)</Label>
            <select id="account_id" name="account_id" className={selectClass}>
              <option value="">Ninguna</option>
              {(accounts ?? []).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
            <p className="text-xs text-muted-foreground">Con una agencia, ve también los trabajos de sus marcas.</p>
          </div>
        </ActionForm>
      </Section>
    </div>
  );
}
