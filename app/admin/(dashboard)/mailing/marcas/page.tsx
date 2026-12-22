import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { unwrap } from "@/lib/data/fetch-or-throw";
import { Button } from "@/components/ui/button";
import { BrandForm } from "@/components/admin/mail-brand-form";

export default async function MailBrandsPage() {
  const supabase = await createClient();
  const brands =
    unwrap(
      await supabase.from("mail_brands").select("*").order("created_at"),
      "las marcas",
    ) ?? [];

  return (
    <div className="max-w-3xl">
      <Button asChild variant="ghost" size="sm" className="-ml-2">
        <Link href="/admin/mailing">
          <ArrowLeft className="size-4" /> Mailing
        </Link>
      </Button>
      <h1 className="mt-2 font-heading text-2xl font-semibold tracking-tight">Marcas</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Cada marca tiene su estilo, su remitente y su cuenta de Brevo. La IA usa la guía y el
        correo de ejemplo para que todo salga con la cara de la marca.
      </p>

      <div className="mt-6 rounded-lg border border-border bg-card p-4 text-sm text-muted-foreground">
        <p className="font-medium text-foreground">Cuenta de Brevo de cada marca</p>
        <p className="mt-1">
          La API key nunca se escribe aquí. Se guarda en Vercel → Settings → Environment Variables:
          la marca principal usa <code>BREVO_API_KEY</code>; un cliente con su propia cuenta usa{" "}
          <code>BREVO_API_KEY_NOMBRE</code> (por ejemplo <code>BREVO_API_KEY_CARBOX</code>) y aquí
          pones ese nombre. Después de agregar la variable hay que volver a desplegar.
        </p>
      </div>

      <div className="mt-6 space-y-6">
        {brands.map((b) => (
          <BrandForm key={b.id} brand={b} />
        ))}
        <BrandForm brand={null} />
      </div>
    </div>
  );
}
