import { InvoiceForm } from "@/components/finanzas/invoice-form";
import { invoiceFormData } from "@/lib/finanzas/load";
import type { Draft } from "@/lib/finanzas/validation";
import { todayRD } from "@/lib/oficina/shared";
import { createClient } from "@/lib/supabase/server";

type Query = { cotizacion?: string | string[]; cliente?: string | string[] };

export default async function NewInvoicePage({ searchParams }: { searchParams: Promise<Query> }) {
  const { cotizacion, cliente } = await searchParams;
  const db = await createClient();
  const data = await invoiceFormData();
  const { data: quote } = typeof cotizacion === "string"
    ? await db.from("crm_quotes").select("*").eq("id", cotizacion).neq("status", "borrador").maybeSingle()
    : { data: null };
  const { data: items } = quote
    ? await db.from("crm_quote_items").select("*").eq("quote_id", quote.id).order("order_index")
    : { data: null };

  const client = data.clients.find((c) => c.id === (quote?.account_id ?? cliente));
  const initial: Draft = {
    account_id: client?.id ?? "",
    quote_id: quote?.id ?? null,
    ecf_type: client?.rnc && !client.is_foreign ? "31" : "32",
    currency: quote?.currency === "USD" ? "USD" : "DOP",
    exchange_rate: "",
    issue_date: todayRD(),
    credit_days: client?.credit_days ?? 0,
    discount: quote?.discount ? String(quote.discount) : "",
    notes: "",
    lines: (items ?? []).map((i) => ({
      service_id: "",
      description: i.description,
      quantity: String(i.quantity),
      unit_price: String(i.unit_price),
      taxable: quote!.tax_enabled,
    })),
  };

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="font-heading text-2xl font-semibold tracking-tight">Nueva factura</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {quote ? `Sale de la cotización ${quote.quote_number}. ` : ""}Se guarda como borrador; después la revisas y la emites.
        </p>
      </div>
      <InvoiceForm id={null} initial={initial} data={data} quoteTotal={quote?.total} />
    </div>
  );
}
