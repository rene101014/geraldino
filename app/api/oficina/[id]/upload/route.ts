import { NextResponse } from "next/server";
import { z } from "zod";
import { startUpload } from "@/lib/google/drive-write";
import { canUpload, folderFor, getJobFor } from "@/lib/oficina/jobs";

const schema = z.object({
  kind: z.enum(["raw", "ref", "final"]),
  name: z.string().min(1).max(300),
  type: z.string().max(200),
  size: z.number().int().positive(),
});

// Paso 1 de la subida: devuelve la URL de Google a la que el navegador manda
// los bytes directamente.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Archivo inválido." }, { status: 400 });
  const f = parsed.data;

  const ctx = await getJobFor((await params).id);
  if (!ctx || !canUpload(ctx.me, ctx.job, f.kind)) {
    return NextResponse.json({ error: "No puedes subir archivos aquí." }, { status: 403 });
  }
  const folder = folderFor(ctx.job, f.kind);
  if (!folder) {
    return NextResponse.json({ error: "Este trabajo aún no tiene carpetas en Drive." }, { status: 409 });
  }
  try {
    const url = await startUpload(
      { name: f.name, mimeType: f.type || "application/octet-stream", size: f.size },
      folder,
      new URL(request.url).origin,
    );
    return NextResponse.json({ url });
  } catch (e) {
    console.error("[oficina] subida:", e);
    return NextResponse.json({ error: "Drive no aceptó la subida." }, { status: 502 });
  }
}
