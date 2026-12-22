import Link from "next/link";
import { Mail, Plus, Settings2 } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { unwrap } from "@/lib/data/fetch-or-throw";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DRAFT_STATUS_LABELS } from "@/lib/mailing/data";
import { createDraft } from "./actions";

const dateFmt = new Intl.DateTimeFormat("es-DO", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "America/Santo_Domingo",
});

export default async function MailingPage() {
  const supabase = await createClient();
  const brands =
    unwrap(
      await supabase.from("mail_brands").select("id, name").order("created_at"),
      "las marcas",
    ) ?? [];
  const drafts =
    unwrap(
      await supabase
        .from("mail_drafts")
        .select("id, title, subject, status, updated_at, sent_at, scheduled_at, ai_cost_usd, mail_brands(name)")
        .order("updated_at", { ascending: false })
        .limit(100),
      "los correos",
    ) ?? [];

  return (
    <div className="max-w-5xl">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-heading text-2xl font-semibold tracking-tight">Mailing</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Pide el correo como se lo pedirías a una persona, revisa la vista previa y envíalo por Brevo.
          </p>
        </div>
        <Button asChild variant="outline" size="sm">
          <Link href="/admin/mailing/marcas">
            <Settings2 className="size-4" /> Marcas
          </Link>
        </Button>
      </div>

      <div className="mt-6 rounded-lg border border-border bg-card p-4">
        <p className="text-sm font-medium">Nuevo correo</p>
        {brands.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">
            Primero <Link href="/admin/mailing/marcas" className="underline">crea una marca</Link>.
          </p>
        ) : (
          <div className="mt-3 flex flex-wrap gap-2">
            {brands.map((b) => (
              <form key={b.id} action={createDraft.bind(null, b.id)}>
                <Button type="submit" size="sm">
                  <Plus className="size-4" /> {b.name}
                </Button>
              </form>
            ))}
          </div>
        )}
      </div>

      <div className="mt-6 divide-y divide-border rounded-lg border border-border bg-card">
        {drafts.length === 0 && (
          <p className="p-6 text-sm text-muted-foreground">Todavía no hay correos.</p>
        )}
        {drafts.map((d) => {
          const when =
            d.status === "enviada" && d.sent_at
              ? `Enviado ${dateFmt.format(new Date(d.sent_at))}`
              : d.status === "programada" && d.scheduled_at
                ? `Programado para ${dateFmt.format(new Date(d.scheduled_at))}`
                : `Editado ${dateFmt.format(new Date(d.updated_at))}`;
          return (
            <Link
              key={d.id}
              href={`/admin/mailing/${d.id}`}
              className="flex items-center gap-4 p-4 transition-colors hover:bg-muted/50"
            >
              <Mail className="size-5 shrink-0 text-muted-foreground" />
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{d.title}</p>
                <p className="truncate text-sm text-muted-foreground">
                  {d.mail_brands?.name} · {d.subject ?? "Sin asunto todavía"}
                </p>
              </div>
              <div className="hidden text-right text-xs text-muted-foreground sm:block">
                <p>{when}</p>
                {Number(d.ai_cost_usd) > 0 && <p>IA: ~US${Number(d.ai_cost_usd).toFixed(2)}</p>}
              </div>
              <Badge variant={d.status === "enviada" ? "default" : "secondary"}>
                {DRAFT_STATUS_LABELS[d.status] ?? d.status}
              </Badge>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
