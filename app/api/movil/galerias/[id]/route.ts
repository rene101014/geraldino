import { syncGalleryPhotos, updateGallery } from "@/app/admin/(dashboard)/galerias/actions";
import { GALLERY_STATUS_LABELS } from "@/lib/data/galleries";
import { adminRoute, changed, one, options, result, rows } from "@/lib/movil/admin";
import { galleryCard } from "@/lib/movil/cards";
import { fail, toFormData } from "@/lib/oficina/movil";

export const GET = adminRoute(async ({ db, id }) => {
  const g = await one(db.from("galleries").select("*").eq("id", id).maybeSingle());
  const [photos, submissions] = await Promise.all([
    rows(db.from("gallery_photos").select("id, drive_file_id, filename").eq("gallery_id", id).order("order_index")),
    rows(
      db
        .from("gallery_submissions")
        .select("id, client_name, note, submitted_at")
        .eq("gallery_id", id)
        .order("submitted_at", { ascending: false }),
    ),
  ]);
  const picks = submissions.length
    ? await rows(
        db
          .from("gallery_selection_items")
          .select("submission_id, filename")
          .in("submission_id", submissions.map((s) => s.id)),
      )
    : [];
  return {
    ...galleryCard(g),
    clientEmail: g.client_email,
    deliveryFormat: g.delivery_format,
    hasPassword: !!g.password_hash,
    selectionLimit: g.selection_limit,
    allowDownloads: g.allow_downloads,
    folderId: g.drive_folder_id,
    folderName: g.drive_folder_name,
    syncedAt: g.last_synced_at,
    statuses: options(GALLERY_STATUS_LABELS),
    photos: photos.map((p) => ({ id: p.id, fileId: p.drive_file_id, name: p.filename })),
    submissions: submissions.map((s) => ({
      id: s.id,
      clientName: s.client_name,
      note: s.note,
      at: s.submitted_at,
      files: [...new Set(picks.filter((p) => p.submission_id === s.id).map((p) => p.filename))].sort(),
    })),
  };
});

export const POST = adminRoute(async ({ db, id, body }) => {
  switch (body.action) {
    case "guardar":
      await one(db.from("galleries").select("id").eq("id", id).maybeSingle());
      return result(await updateGallery(id, { error: null, success: false }, toFormData(body)));
    case "estado":
      if (typeof body.status !== "string" || !Object.hasOwn(GALLERY_STATUS_LABELS, body.status)) break;
      return changed(db.from("galleries").update({ status: body.status }).eq("id", id).select("id"));
    case "borrar":
      return changed(db.from("galleries").delete().eq("id", id).select("id"));
    case "sincronizar": {
      const r = await syncGalleryPhotos(id);
      return r.error ? fail(r.error, 422) : { ok: true, count: r.count };
    }
  }
  return fail("Datos inválidos.", 400);
});
