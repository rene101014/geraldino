import { createQuote } from "@/app/admin/(dashboard)/cotizaciones/actions";
import { adminRoute, result, rows } from "@/lib/movil/admin";
import { quoteCard } from "@/lib/movil/cards";

export const GET = adminRoute(async ({ db }) => ({
  quotes: (
    await rows(db.from("crm_quotes").select("*").order("created_at", { ascending: false }).limit(300))
  ).map(quoteCard),
}));

export const POST = adminRoute(async ({ body }) => result(await createQuote(body)));
