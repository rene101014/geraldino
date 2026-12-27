import { createProject } from "@/app/admin/(dashboard)/crm/actions";
import { adminRoute, result } from "@/lib/movil/admin";
import { toFormData } from "@/lib/oficina/movil";

export const POST = adminRoute(async ({ body }) =>
  result(await createProject({ error: null, success: false }, toFormData(body))),
);
