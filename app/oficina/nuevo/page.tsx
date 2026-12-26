import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { getMember } from "@/lib/auth/member";
import { createServiceClient } from "@/lib/supabase/service";
import { createOwnJob } from "@/app/oficina/actions";
import { myAccounts } from "@/lib/oficina/jobs";
import { RequestForm } from "@/components/oficina/request-form";
import { ActionForm } from "@/components/oficina/action-form";
import { Field, selectClass } from "@/components/oficina/job-form";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { todayRD } from "@/lib/oficina/shared";

export default async function NewOwnJobPage() {
  const me = await getMember();
  if (me?.role === "cliente") return <RequestPage accounts={await myAccounts(me)} own={me.account_id!} />;
  if (me?.role !== "camarografo") notFound();
  const db = createServiceClient();
  // Solo nombres: el camarógrafo no ve contactos ni montos del CRM.
  const [accounts, editors] = await Promise.all([
    db.from("crm_accounts").select("id, name").order("name"),
    db.from("team_members").select("user_id, name").eq("role", "editor").eq("active", true).order("name"),
  ]);

  return (
    <div className="space-y-6">
      <Link href="/oficina" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" aria-hidden /> Tus trabajos
      </Link>
      <h1 className="font-heading text-2xl font-semibold tracking-tight">Nueva grabación</h1>
      <ActionForm action={createOwnJob} submit="Crear y subir material" goToJob="/oficina" className="space-y-5">
        <Field id="title" label="Qué grabaste">
          <Input id="title" name="title" required placeholder="Reel de apertura" />
        </Field>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field id="account_id" label="Cliente">
            <select id="account_id" name="account_id" className={selectClass}>
              <option value="">No está en la lista</option>
              {(accounts.data ?? []).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </Field>
          <Field id="client_name" label="Otro cliente" hint="Solo si no está en la lista.">
            <Input id="client_name" name="client_name" />
          </Field>
          <Field id="shoot_date" label="Fecha de grabación">
            <Input id="shoot_date" name="shoot_date" type="date" required defaultValue={todayRD()} />
          </Field>
          <Field id="location" label="Lugar (opcional)">
            <Input id="location" name="location" />
          </Field>
          {(editors.data ?? []).length > 1 ? (
            <Field id="editor_id" label="Editor">
              <select id="editor_id" name="editor_id" required className={selectClass}>
                <option value="">Elige</option>
                {editors.data!.map((e) => <option key={e.user_id} value={e.user_id}>{e.name}</option>)}
              </select>
            </Field>
          ) : null}
        </div>
        <Field id="brief" label="Instrucciones para el editor (opcional)">
          <Textarea id="brief" name="brief" rows={4} />
        </Field>
        <Field id="refs" label="Enlaces de referencia (opcional)" hint="Uno por línea.">
          <Textarea id="refs" name="refs" rows={2} />
        </Field>
      </ActionForm>
    </div>
  );
}

function RequestPage({ accounts, own }: { accounts: { id: string; name: string }[]; own: string }) {
  return (
    <div className="space-y-6">
      <Link href="/oficina" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" aria-hidden /> Tus trabajos
      </Link>
      <div>
        <h1 className="font-heading text-2xl font-semibold tracking-tight">Solicitar agenda</h1>
        <p className="mt-1 text-muted-foreground">Te confirmamos la fecha por correo.</p>
      </div>
      <RequestForm>
        <Field id="title" label="Qué necesitas">
          <Input id="title" name="title" required placeholder="Reel de lanzamiento" />
        </Field>
        <div className="grid gap-5 sm:grid-cols-2">
          {accounts.length > 1 ? (
            <Field id="account_id" label="Marca">
              <select id="account_id" name="account_id" defaultValue={own} className={selectClass}>
                {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            </Field>
          ) : null}
          <Field id="shoot_date" label="Fecha que prefieres">
            <Input id="shoot_date" name="shoot_date" type="date" required min={todayRD()} />
          </Field>
          <Field id="shoot_time" label="Hora">
            <Input id="shoot_time" name="shoot_time" placeholder="3:00 p. m." />
          </Field>
          <Field id="location" label="Lugar">
            <Input id="location" name="location" />
          </Field>
        </div>
        <Field id="brief" label="Cuéntanos la idea">
          <Textarea id="brief" name="brief" rows={5} />
        </Field>
        <Field id="refs" label="Enlaces de referencia (opcional)" hint="Uno por línea.">
          <Textarea id="refs" name="refs" rows={2} placeholder="https://www.instagram.com/reel/…" />
        </Field>
        <Field id="files" label="Fotos o videos de referencia (opcional)">
          <Input id="files" name="files" type="file" multiple />
        </Field>
      </RequestForm>
    </div>
  );
}
