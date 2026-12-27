import { createGallery } from "@/app/admin/(dashboard)/galerias/actions";
import { adminRoute, result, rows } from "@/lib/movil/admin";
import { galleryCard } from "@/lib/movil/cards";
import { toFormData } from "@/lib/oficina/movil";

export const GET = adminRoute(async ({ db }) => {
  const [galleries, covers] = await Promise.all([
    rows(db.from("galleries").select("*").order("created_at", { ascending: false })),
    rows(db.from("gallery_photos").select("gallery_id, drive_file_id").eq("order_index", 0)),
  ]);
  const cover = new Map(covers.map((c) => [c.gallery_id, c.drive_file_id]));
  return { galleries: galleries.map((g) => ({ ...galleryCard(g), cover: cover.get(g.id) ?? null })) };
});

export const POST = adminRoute(async ({ body }) =>
  result(await createGallery({ error: null, success: false }, toFormData(body))),
);
