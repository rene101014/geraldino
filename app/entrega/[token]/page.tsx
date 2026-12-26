import type { Metadata } from "next";
import { Download } from "lucide-react";
import { createServiceClient } from "@/lib/supabase/service";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = {
  title: "Tus archivos",
  robots: { index: false, follow: false },
};
export const dynamic = "force-dynamic";

const size = (n: number | null) =>
  !n ? "" : n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : `${Math.max(1, Math.round(n / 1e6))} MB`;

export default async function DeliveryPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const db = createServiceClient();
  const { data: job } = await db
    .from("office_jobs")
    .select("id, title, client_name, finals_folder_id")
    .eq("delivery_token", token)
    .eq("status", "entregado")
    .maybeSingle();

  if (!job) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center gap-2 px-6 text-center">
        <h1 className="font-heading text-2xl font-semibold">Esta entrega no está disponible</h1>
        <p className="text-sm text-muted-foreground">Revisa el enlace o escríbenos a hola@geraldinodr.com.</p>
      </main>
    );
  }
  const { data } = await db
    .from("office_files")
    .select("id, name, mime_type, size_bytes, drive_file_id")
    .eq("job_id", job.id)
    .eq("kind", "final")
    .order("name");
  const files = data ?? [];

  return (
    <main className="mx-auto w-full max-w-4xl px-5 py-14">
      <p className="font-heading text-lg font-semibold">Geraldino</p>
      <h1 className="font-heading mt-8 text-balance text-3xl font-semibold tracking-tight md:text-4xl">{job.title}</h1>
      <p className="mt-2 text-muted-foreground">{job.client_name}, tus archivos están listos.</p>
      <Button asChild variant="outline" className="mt-6">
        <a href={`https://drive.google.com/drive/folders/${job.finals_folder_id}`} target="_blank" rel="noopener noreferrer">
          Abrir todo en Drive
        </a>
      </Button>
      <ul className="mt-10 grid gap-6 sm:grid-cols-2">
        {files.map((f) => (
          <li key={f.id} className="overflow-hidden rounded-xl border border-border bg-card">
            {/^(video|image)\//.test(f.mime_type ?? "") ? (
              <iframe
                src={`https://drive.google.com/file/d/${f.drive_file_id}/preview`}
                title={f.name}
                loading="lazy"
                allow="fullscreen"
                className="aspect-video w-full border-0"
              />
            ) : null}
            <div className="flex items-center justify-between gap-3 p-4">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{f.name}</p>
                <p className="text-xs text-muted-foreground">{size(f.size_bytes)}</p>
              </div>
              <Button asChild size="sm">
                <a href={`https://drive.google.com/uc?export=download&id=${f.drive_file_id}`} target="_blank" rel="noopener noreferrer">
                  <Download className="size-4" aria-hidden /> Descargar
                </a>
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </main>
  );
}
