import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { InvoicePaper } from "@/components/finanzas/invoice-paper";
import { PrintButton } from "@/components/finanzas/print-button";
import { ADMIN_THEME } from "@/lib/admin/theme";
import { createServiceClient } from "@/lib/supabase/service";

export const metadata: Metadata = { title: "Factura", robots: { index: false, follow: false } };

// Pública: el enlace secreto es el permiso. Un borrador no se ve.
export default async function PublicInvoicePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const db = createServiceClient();
  const { data: invoice } = await db.from("invoices").select("*").eq("token", token).eq("status", "emitida").maybeSingle();
  if (!invoice) notFound();
  const [lines, company, modifies] = await Promise.all([
    db.from("invoice_lines").select("*").eq("invoice_id", invoice.id).order("position"),
    db.from("company_settings").select("*").eq("id", true).maybeSingle(),
    invoice.modifies_id ? db.from("invoices").select("number, ncf").eq("id", invoice.modifies_id).maybeSingle() : null,
  ]);
  if (!lines.data || !company.data) throw new Error("No se pudo leer la factura");

  return (
    <main style={ADMIN_THEME} className="min-h-screen bg-background px-4 py-8 print:p-0">
      <div className="mx-auto max-w-3xl space-y-4">
        <PrintButton />
        <InvoicePaper invoice={invoice} lines={lines.data} company={company.data} modifies={modifies?.data} />
      </div>
    </main>
  );
}
