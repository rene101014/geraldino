import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { MailingStudio } from "@/components/admin/mailing-studio";
import type { MailBrand, MailDraft } from "@/lib/mailing/shared";

// Las acciones de envío (Brevo) se ejecutan desde esta página.
export const maxDuration = 60;

export default async function MailingDraftPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createClient();
  const { data } = await supabase
    .from("mail_drafts")
    .select("*, mail_brands(*)")
    .eq("id", id)
    .single();
  if (!data || !data.mail_brands) notFound();

  const { mail_brands: brand, ...draft } = data;
  return (
    <MailingStudio
      draft={draft as unknown as MailDraft}
      brand={brand as MailBrand}
    />
  );
}
