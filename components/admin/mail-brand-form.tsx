"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { saveBrand } from "@/app/admin/(dashboard)/mailing/actions";
import type { MailBrand } from "@/lib/mailing/shared";

export function BrandForm({ brand }: { brand: MailBrand | null }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const [f, setF] = useState({
    name: brand?.name ?? "",
    style_guide: brand?.style_guide ?? "",
    example_html: brand?.example_html ?? "",
    sender_name: brand?.sender_name ?? "",
    sender_email: brand?.sender_email ?? "",
    reply_to: brand?.reply_to ?? "",
    brevo_key_env: brand?.brevo_key_env ?? "BREVO_API_KEY",
    default_list_id: brand?.default_list_id ? String(brand.default_list_id) : "",
    test_email: brand?.test_email ?? "",
  });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) =>
    setF((p) => ({ ...p, [k]: e.target.value }));

  function save() {
    start(async () => {
      const r = await saveBrand({
        ...f,
        id: brand?.id,
        default_list_id: f.default_list_id ? Number(f.default_list_id) : null,
      });
      if (!r.ok) return void toast.error(r.error);
      toast.success("Marca guardada");
      if (!brand) setOpen(false);
      router.refresh();
    });
  }

  if (!open) {
    return (
      <div className="flex items-center justify-between rounded-lg border border-border bg-card p-4">
        <div>
          <p className="font-medium">{brand ? brand.name : "Nueva marca"}</p>
          {brand && (
            <p className="text-sm text-muted-foreground">
              {brand.sender_name} &lt;{brand.sender_email}&gt; · {brand.brevo_key_env}
            </p>
          )}
        </div>
        <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
          {brand ? "Editar" : "Agregar marca"}
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-4 rounded-lg border border-border bg-card p-5">
      <p className="font-medium">{brand ? `Editar ${brand.name}` : "Nueva marca"}</p>
      <Field label="Nombre">
        <Input value={f.name} onChange={set("name")} placeholder="Carbox" />
      </Field>
      <Field
        label="Guía de estilo y tono"
        hint="Público, cómo habla la marca, colores (en hex), tipografías, logo (URL), teléfono de WhatsApp, cómo cierran los correos…"
      >
        <Textarea value={f.style_guide} onChange={set("style_guide")} rows={8} />
      </Field>
      <Field
        label="Correo de ejemplo (HTML, opcional)"
        hint="Pega el HTML de un correo de la marca que te guste. La IA lo usa como referencia."
      >
        <Textarea
          value={f.example_html}
          onChange={set("example_html")}
          rows={4}
          className="font-mono text-xs"
        />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Remitente (nombre)">
          <Input value={f.sender_name} onChange={set("sender_name")} />
        </Field>
        <Field label="Remitente (correo)" hint="Debe estar verificado en esa cuenta de Brevo.">
          <Input value={f.sender_email} onChange={set("sender_email")} type="email" />
        </Field>
        <Field label="Responder a (opcional)">
          <Input value={f.reply_to} onChange={set("reply_to")} type="email" />
        </Field>
        <Field label="Correo para pruebas">
          <Input value={f.test_email} onChange={set("test_email")} type="email" />
        </Field>
        <Field label="Variable con la API key de Brevo">
          <Input
            value={f.brevo_key_env}
            onChange={set("brevo_key_env")}
            className="font-mono"
          />
        </Field>
        <Field label="ID de la lista por defecto (opcional)">
          <Input value={f.default_list_id} onChange={set("default_list_id")} inputMode="numeric" />
        </Field>
      </div>
      <div className="flex gap-2">
        <Button onClick={save} disabled={pending}>
          {pending && <Loader2 className="size-4 animate-spin" />} Guardar
        </Button>
        <Button variant="ghost" onClick={() => setOpen(false)} disabled={pending}>
          Cancelar
        </Button>
      </div>
    </div>
  );
}

function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <Label>{label}</Label>
      {children}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}
