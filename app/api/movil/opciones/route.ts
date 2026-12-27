import { adminRoute, rows } from "@/lib/movil/admin";

// Listas para los formularios de la app.
export const GET = adminRoute(async ({ db }) => {
  const [accounts, services, team] = await Promise.all([
    rows(db.from("crm_accounts").select("id, name, email, type").order("name")),
    rows(db.from("services").select("id, title").eq("published", true).order("order_index")),
    rows(db.from("team_members").select("user_id, name, role").eq("active", true).order("name")),
  ]);
  const people = (role: string) =>
    team.filter((m) => m.role === role).map((m) => ({ id: m.user_id, name: m.name }));
  return {
    accounts,
    services: services.map((s) => ({ id: s.id, name: s.title })),
    cameras: people("camarografo"),
    editors: people("editor"),
  };
});
