import { getStatsAction } from "@/app/admin/(dashboard)/mailing/actions";
import { adminRoute } from "@/lib/movil/admin";
import { fail } from "@/lib/oficina/movil";

export const GET = adminRoute(async ({ id }) => {
  const r = await getStatsAction(id);
  if (!r.ok || !r.data) return fail(r.ok ? "Todavía no hay resultados." : r.error, 422);
  const s = r.data;
  return {
    sent: s.sent,
    delivered: s.delivered,
    opened: s.uniqueViews,
    clicked: s.uniqueClicks,
    unsubscribed: s.unsubscriptions,
  };
});
