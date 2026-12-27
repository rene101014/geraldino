import { convertQuoteToProject, updateQuote } from "@/app/admin/(dashboard)/cotizaciones/actions";
import { QUOTE_STATUS_LABELS, quoteStatusPatch } from "@/lib/data/quotes";
import { adminRoute, changed, one, options, result, rows } from "@/lib/movil/admin";
import { quoteCard } from "@/lib/movil/cards";
import { fail } from "@/lib/oficina/movil";
import { whatsappUrl } from "@/lib/oficina/shared";
import { getSiteUrl } from "@/lib/seo/site-url";

export const GET = adminRoute(async ({ db, id }) => {
  const q = await one(db.from("crm_quotes").select("*").eq("id", id).maybeSingle());
  const [items, accounts] = await Promise.all([
    rows(db.from("crm_quote_items").select("*").eq("quote_id", id).order("order_index")),
    q.account_id
      ? rows(db.from("crm_accounts").select("id, whatsapp, phone").eq("id", q.account_id))
      : [],
  ]);
  const url = `${getSiteUrl()}/cotizacion/${q.token}`;
  const phone = accounts[0]?.whatsapp || accounts[0]?.phone;
  return {
    ...quoteCard(q),
    clientEmail: q.client_email,
    taxEnabled: q.tax_enabled,
    taxRate: Number(q.tax_rate),
    discount: Number(q.discount),
    subtotal: Number(q.subtotal),
    taxAmount: Number(q.tax_amount),
    notes: q.notes,
    terms: q.terms,
    projectId: q.project_id,
    url,
    whatsappUrl: phone
      ? whatsappUrl(phone, `Hola${q.client_name ? `, ${q.client_name}` : ""}. Te comparto la cotización "${q.title}": ${url}`)
      : null,
    statuses: options(QUOTE_STATUS_LABELS),
    items: items.map((i) => ({
      id: i.id,
      serviceId: i.service_id,
      description: i.description,
      quantity: Number(i.quantity),
      unitPrice: Number(i.unit_price),
      total: Number(i.line_total),
    })),
  };
});

export const POST = adminRoute(async ({ db, id, body }) => {
  switch (body.action) {
    case "guardar":
      await one(db.from("crm_quotes").select("id").eq("id", id).maybeSingle());
      return result(await updateQuote(id, body));
    case "estado":
      if (typeof body.status !== "string" || !Object.hasOwn(QUOTE_STATUS_LABELS, body.status)) break;
      return changed(db.from("crm_quotes").update(quoteStatusPatch(body.status)).eq("id", id).select("id"));
    case "borrar":
      return changed(db.from("crm_quotes").delete().eq("id", id).select("id"));
    case "convertir": {
      const r = await convertQuoteToProject(id);
      return r.error ? fail(r.error, 422) : { ok: true, id: r.accountId ?? null };
    }
  }
  return fail("Datos inválidos.", 400);
});
