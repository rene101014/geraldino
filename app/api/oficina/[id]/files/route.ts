import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createServiceClient } from "@/lib/supabase/service";
import { getFile } from "@/lib/google/drive-write";
import { canUpload, folderFor, getJobFor } from "@/lib/oficina/jobs";

const schema = z.object({
  kind: z.enum(["raw", "ref", "final"]),
  fileId: z.string().regex(/^[a-zA-Z0-9_-]+$/),
});

// Paso 2: registra el archivo ya subido, tras comprobar con Google que de
// verdad está en la carpeta de este trabajo.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Datos inválidos." }, { status: 400 });
  const { kind, fileId } = parsed.data;

  const ctx = await getJobFor(id);
  if (!ctx || !canUpload(ctx.me, ctx.job, kind)) {
    return NextResponse.json({ error: "No puedes subir archivos aquí." }, { status: 403 });
  }
  try {
    const file = await getFile(fileId);
    const folder = folderFor(ctx.job, kind);
    if (!folder || file.trashed || !file.parents?.includes(folder)) {
      return NextResponse.json({ error: "El archivo no está en este trabajo." }, { status: 400 });
    }
    const { error } = await createServiceClient().from("office_files").upsert(
      {
        job_id: id,
        kind,
        drive_file_id: file.id,
        name: file.name,
        mime_type: file.mimeType,
        size_bytes: file.size ? Number(file.size) : null,
        uploaded_by: ctx.me.user_id,
      },
      { onConflict: "drive_file_id" },
    );
    if (error) throw new Error(error.message);
  } catch (e) {
    console.error("[oficina] registro:", e);
    return NextResponse.json({ error: "No se pudo registrar el archivo." }, { status: 502 });
  }
  revalidatePath(`/oficina/${id}`);
  revalidatePath(`/admin/oficina/${id}`);
  return NextResponse.json({ ok: true });
}
