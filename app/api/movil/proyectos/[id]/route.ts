import { updateProject } from "@/app/admin/(dashboard)/crm/actions";
import { PROJECT_STATUS_LABELS } from "@/lib/data/crm";
import { adminRoute, changed, one, result } from "@/lib/movil/admin";
import { fail, toFormData } from "@/lib/oficina/movil";

export const POST = adminRoute(async ({ db, id, body }) => {
  const gallery = typeof body.gallery_id === "string" ? body.gallery_id : null;
  switch (body.action) {
    case "guardar":
      await one(db.from("crm_projects").select("id").eq("id", id).maybeSingle());
      return result(await updateProject(id, { error: null, success: false }, toFormData(body)));
    case "estado":
      if (typeof body.status !== "string" || !Object.hasOwn(PROJECT_STATUS_LABELS, body.status)) break;
      return changed(db.from("crm_projects").update({ status: body.status }).eq("id", id).select("id"));
    case "borrar":
      return changed(db.from("crm_projects").delete().eq("id", id).select("id"));
    case "enlazar_galeria":
      if (!gallery) break;
      // Solo si está libre: no se le quita a otro trabajo.
      return changed(
        db.from("galleries").update({ project_id: id }).eq("id", gallery).is("project_id", null).select("id"),
      );
    case "soltar_galeria":
      if (!gallery) break;
      return changed(
        db.from("galleries").update({ project_id: null }).eq("id", gallery).eq("project_id", id).select("id"),
      );
  }
  return fail("Datos inválidos.", 400);
});
