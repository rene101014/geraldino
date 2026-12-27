import { updateAccount } from "@/app/admin/(dashboard)/crm/actions";
import { adminRoute, changed, one, result, rows } from "@/lib/movil/admin";
import { accountCard, projectCard, quoteCard } from "@/lib/movil/cards";
import { fail, jobCard, toFormData } from "@/lib/oficina/movil";

export const GET = adminRoute(async ({ db, id }) => {
  const a = await one(db.from("crm_accounts").select("*").eq("id", id).maybeSingle());
  const [children, projects, quotes, jobs, galleries, parents] = await Promise.all([
    rows(db.from("crm_accounts").select("*").eq("parent_id", id).order("name")),
    rows(db.from("crm_projects").select("*").eq("account_id", id).order("created_at", { ascending: false })),
    rows(db.from("crm_quotes").select("*").eq("account_id", id).order("created_at", { ascending: false })),
    rows(db.from("office_jobs").select("*").eq("account_id", id).order("shoot_date", { ascending: false }).limit(50)),
    rows(db.from("galleries").select("id, title, project_id").order("created_at", { ascending: false })),
    a.parent_id ? rows(db.from("crm_accounts").select("id, name").eq("id", a.parent_id)) : [],
  ]);
  const pick = (project: string | null) =>
    galleries.filter((g) => g.project_id === project).map((g) => ({ id: g.id, name: g.title }));
  return {
    ...accountCard(a),
    email: a.email,
    phone: a.phone,
    whatsapp: a.whatsapp,
    rnc: a.rnc,
    address: a.address,
    website: a.website_url,
    notes: a.notes,
    parent: parents[0] ?? null,
    children: children.map(accountCard),
    projects: projects.map((p) => ({ ...projectCard(p), galleries: pick(p.id) })),
    quotes: quotes.map(quoteCard),
    jobs: jobs.map(jobCard),
    freeGalleries: pick(null),
  };
});

export const POST = adminRoute(async ({ db, id, body }) => {
  switch (body.action) {
    case "guardar":
      await one(db.from("crm_accounts").select("id").eq("id", id).maybeSingle());
      return result(await updateAccount(id, { error: null, success: false }, toFormData(body)));
    case "borrar":
      return changed(db.from("crm_accounts").delete().eq("id", id).select("id"));
  }
  return fail("Datos inválidos.", 400);
});
