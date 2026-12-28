import { addPayment, deleteDraft, issueInvoice, saveInvoice, setNcf, voidPayment } from "@/app/finanzas/actions";
import { draftOf } from "@/lib/finanzas/load";
import type { Draft } from "@/lib/finanzas/validation";
import { financeRoute, one, result, rows } from "@/lib/movil/admin";
import { invoiceCard } from "@/lib/movil/finanzas";
import { fail, toFormData } from "@/lib/oficina/movil";
import { getSiteUrl } from "@/lib/seo/site-url";

export const GET = financeRoute(async ({ db, id }) => {
  const i = await one(db.from("invoices").select("*").eq("id", id).maybeSingle());
  const [lines, payments, client] = await Promise.all([
    rows(db.from("invoice_lines").select("*").eq("invoice_id", id).order("position")),
    rows(db.from("invoice_payments").select("*").eq("invoice_id", id).order("created_at")),
    i.account_id ? rows(db.from("crm_accounts").select("id, name").eq("id", i.account_id)) : [],
  ]);
  const draft = i.status === "borrador";
  const url = `${getSiteUrl()}/factura/${i.token}`;
  return {
    ...invoiceCard(i, new Map(client.map((c) => [c.id, c.name]))),
    internalNumber: i.number,
    ncf: i.ncf,
    credit: i.ecf_type === "34",
    subtotal: i.subtotal,
    discount: i.discount,
    tax: i.tax_amount,
    rate: i.currency === "USD" ? String(i.exchange_rate) : "",
    notes: i.notes,
    draft: draft ? draftOf(i, lines) : null,
    url: draft ? null : url,
    whatsappUrl: draft
      ? null
      : `https://wa.me/?text=${encodeURIComponent(`Hola, le comparto ${i.ecf_type === "34" ? "la nota de crédito" : "la factura"} ${i.ncf ?? i.number}: ${url}`)}`,
    lines: lines.map((l) => ({ id: l.id, description: l.description, quantity: l.quantity, unitPrice: l.unit_price, total: l.line_total })),
    payments: payments.map((p) => ({
      id: p.id, date: p.paid_on, amount: p.amount, withheld: p.withheld_isr + p.withheld_itbis, reference: p.reference, voided: !!p.voided_at,
    })),
  };
});

export const POST = financeRoute(async ({ db, id, body }) => {
  switch (body.action) {
    case "guardar":
      return result(await saveInvoice(id, { quote_id: null, ...(body.draft as Partial<Draft>) } as Draft));
    case "emitir": {
      const i = await one(db.from("invoices").select("*").eq("id", id).maybeSingle());
      const lines = await rows(db.from("invoice_lines").select("*").eq("invoice_id", id).order("position"));
      return result(await issueInvoice(id, draftOf(i, lines)));
    }
    case "borrar":
      return result(await deleteDraft(id));
    case "cobrar":
      return result(await addPayment(id, toFormData(body)));
    case "anular_cobro": {
      // El cobro tiene que ser de esta factura.
      const p = await one(db.from("invoice_payments").select("id").eq("id", String(body.payment_id)).eq("invoice_id", id).maybeSingle());
      return result(await voidPayment(p.id));
    }
    case "comprobante":
      return result(await setNcf(id, toFormData(body)));
  }
  return fail("Datos inválidos.", 400);
});
