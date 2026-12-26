import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { addMember, memberLink, setMemberActive } from "@/app/oficina/actions";
import { ActionButton, ActionForm } from "@/components/oficina/action-form";
import { Section } from "@/components/oficina/job-parts";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getMember } from "@/lib/auth/member";
import { createServiceClient } from "@/lib/supabase/service";

export default async function ClientTeamPage() {
  const me = await getMember();
  if (me?.role !== "cliente") notFound();
  const { data: team } = await createServiceClient()
    .from("team_members")
    .select("user_id, name, email, active")
    .eq("account_id", me.account_id!)
    .eq("role", "cliente_editor")
    .order("created_at");

  return (
    <div className="space-y-6">
      <Link href="/oficina" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" aria-hidden /> Tus trabajos
      </Link>
      <div>
        <h1 className="font-heading text-2xl font-semibold tracking-tight">Tu equipo</h1>
        <p className="mt-1 text-muted-foreground">Tus editores solo ven el material que tú les envíes.</p>
      </div>
      {team?.length ? (
        <ul className="divide-y divide-border rounded-xl border border-border bg-card">
          {team.map((m) => (
            <li key={m.user_id} className="space-y-3 p-4">
              <div>
                <p className="font-medium">{m.name}{m.active ? "" : " (sin acceso)"}</p>
                <p className="text-sm text-muted-foreground">{m.email}</p>
              </div>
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
            </li>
          ))}
        </ul>
      ) : null}
      <Section title="Agregar un editor">
        <ActionForm action={addMember} submit="Agregar" className="space-y-4">
          <input type="hidden" name="role" value="cliente_editor" />
          <div className="space-y-1.5">
            <Label htmlFor="name">Nombre</Label>
            <Input id="name" name="name" required />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="email">Correo de Google</Label>
            <Input id="email" name="email" type="email" required />
            <p className="text-xs text-muted-foreground">El que usa en Google Drive, para poder descargar el material.</p>
          </div>
        </ActionForm>
      </Section>
    </div>
  );
}
