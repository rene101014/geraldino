"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Upload } from "lucide-react";
import type { FileKind } from "@/lib/oficina/shared";

const CHUNK = 32 * 1024 * 1024; // Google exige múltiplos de 256 KB
const MAX_RETRIES = 8;

type Item = { key: string; name: string; pct: number; state: "sube" | "listo" | "error"; error?: string };
type Reply = { status: number; range: string | null; body: string };

function put(url: string, body: Blob | null, range: string, onProgress?: (n: number) => void) {
  return new Promise<Reply>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.setRequestHeader("Content-Range", range);
    xhr.upload.onprogress = (e) => onProgress?.(e.loaded);
    xhr.onload = () =>
      resolve({ status: xhr.status, range: xhr.getResponseHeader("Range"), body: xhr.responseText });
    xhr.onerror = () => reject(new Error("Sin conexión"));
    xhr.send(body);
  });
}

// Subida reanudable por partes: si se corta internet, pregunta a Google por
// dónde iba y sigue desde ahí en vez de empezar de cero.
async function sendToDrive(file: File, url: string, onProgress: (pct: number) => void): Promise<string> {
  let offset = 0;
  let retries = 0;
  let check = false;
  for (;;) {
    try {
      const end = Math.min(offset + CHUNK, file.size);
      const start = offset;
      const res = check
        ? await put(url, null, `bytes */${file.size}`)
        : await put(url, file.slice(start, end), `bytes ${start}-${end - 1}/${file.size}`, (n) =>
            onProgress(Math.min(99, ((start + n) / file.size) * 100)),
          );
      if (res.status === 200 || res.status === 201) return (JSON.parse(res.body) as { id: string }).id;
      if (res.status === 308) {
        const last = res.range?.match(/-(\d+)$/)?.[1];
        // Sin cabecera Range: al consultar no hay nada nuevo guardado.
        offset = last ? Number(last) + 1 : check ? offset : end;
        check = false;
        if (offset > start) retries = 0;
        continue;
      }
      // Un 4xx al mandar bytes puede ser solo una posición vieja (Chrome repite
      // la petición por su cuenta tras un corte): se consulta antes de rendirse.
      if (check && res.status < 500 && res.status !== 429) {
        throw Object.assign(new Error("Google rechazó el archivo. Vuelve a subirlo."), { fatal: true });
      }
      throw new Error("Google no respondió");
    } catch (e) {
      if ((e as { fatal?: boolean }).fatal || ++retries > MAX_RETRIES) throw e;
      check = true;
      await new Promise((r) => setTimeout(r, Math.min(30_000, 1000 * 2 ** retries)));
    }
  }
}

async function post<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(data.error ?? "Algo falló. Intenta de nuevo.");
  return data;
}

// Sube un archivo a la carpeta del trabajo y lo registra.
export async function uploadToJob(
  jobId: string,
  kind: FileKind,
  file: File,
  onProgress: (pct: number) => void,
) {
  if (!file.size) throw new Error("El archivo está vacío.");
  const base = `/api/oficina/${jobId}`;
  const { url } = await post<{ url: string }>(`${base}/upload`, {
    kind,
    name: file.name,
    type: file.type,
    size: file.size,
  });
  const fileId = await sendToDrive(file, url, onProgress);
  await post(`${base}/files`, { kind, fileId });
}

export function Uploader({ jobId, kind, label }: { jobId: string; kind: FileKind; label: string }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const [items, setItems] = useState<Item[]>([]);
  const busy = items.some((i) => i.state === "sube");

  useEffect(() => {
    if (!busy) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [busy]);

  function add(files: FileList | null) {
    for (const file of Array.from(files ?? [])) {
      const key = crypto.randomUUID();
      const patch = (p: Partial<Item>) =>
        setItems((all) => all.map((i) => (i.key === key ? { ...i, ...p } : i)));
      setItems((all) => [...all, { key, name: file.name, pct: 0, state: "sube" }]);
      // De uno en uno: subir varios videos a la vez satura la conexión.
      queue.current = queue.current.then(async () => {
        try {
          await uploadToJob(jobId, kind, file, (pct) => patch({ pct }));
          patch({ pct: 100, state: "listo" });
          router.refresh();
        } catch (e) {
          patch({ state: "error", error: e instanceof Error ? e.message : "Falló la subida." });
        }
      });
    }
    if (input.current) input.current.value = "";
  }

  return (
    <div className="space-y-3">
      <label
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          add(e.dataTransfer.files);
        }}
        className="flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed border-border px-4 py-8 text-center text-sm focus-within:border-primary hover:border-primary"
      >
        <Upload className="size-5" aria-hidden />
        <span className="font-medium">{label}</span>
        <input ref={input} type="file" multiple className="sr-only" onChange={(e) => add(e.target.files)} />
      </label>
      {busy ? (
        <p className="text-xs text-muted-foreground">No cierres esta página hasta que termine.</p>
      ) : null}
      <ul className="space-y-2">
        {items.map((i) => (
          <li key={i.key} className="text-sm">
            <div className="flex justify-between gap-3">
              <span className="truncate">{i.name}</span>
              <span className={i.state === "error" ? "text-destructive" : "text-muted-foreground"}>
                {i.state === "listo" ? "Listo" : i.state === "error" ? i.error : `${Math.floor(i.pct)}%`}
              </span>
            </div>
            {i.state === "sube" ? <progress className="h-1.5 w-full accent-primary" max={100} value={i.pct} /> : null}
          </li>
        ))}
      </ul>
    </div>
  );
}
