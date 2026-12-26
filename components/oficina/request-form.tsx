"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { requestJob } from "@/app/oficina/actions";
import { uploadToJob } from "@/components/oficina/uploader";
import { Button } from "@/components/ui/button";

// Crea la solicitud y después sube los archivos de referencia directo a Drive:
// no pueden ir dentro del formulario porque el servidor no acepta archivos grandes.
export function RequestForm({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [jobId, setJobId] = useState<string | null>(null);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const files = (fd.getAll("files") as File[]).filter((f) => f.size > 0);
    fd.delete("files");
    setError(null);
    setStatus("Enviando…");
    try {
      const res = await requestJob({}, fd);
      if (!res.jobId) {
        setError(res.error ?? "No se pudo enviar. Intenta de nuevo.");
        return;
      }
      const failed: string[] = [];
      for (const [i, file] of files.entries()) {
        const label = `Subiendo referencia ${i + 1} de ${files.length}`;
        setStatus(label);
        await uploadToJob(res.jobId, "ref", file, (pct) =>
          setStatus(`${label}, ${Math.floor(pct)}%`),
        ).catch(() => failed.push(file.name));
      }
      if (failed.length) {
        setJobId(res.jobId);
        setError(`La solicitud se envió, pero no subió: ${failed.join(", ")}.`);
        return;
      }
      router.push(`/oficina/${res.jobId}`);
    } catch {
      setError("No se pudo enviar. Revisa tu conexión.");
    } finally {
      setStatus(null);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-5">
      {children}
      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
      {jobId ? (
        // Ya existe: volver a enviar el formulario la duplicaría.
        <Button type="button" onClick={() => router.push(`/oficina/${jobId}`)}>Abrir la solicitud</Button>
      ) : (
        <Button type="submit" disabled={!!status}>{status ?? "Enviar solicitud"}</Button>
      )}
    </form>
  );
}
