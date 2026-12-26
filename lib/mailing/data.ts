import { createClient } from "@/lib/supabase/server";
import { isAdmin } from "@/lib/auth/member";

export type { MailBrand, MailDraft } from "@/lib/mailing/shared";
export { DRAFT_STATUS_LABELS } from "@/lib/mailing/shared";

// Supabase autenticado + comprobación de sesión. Las acciones que tocan Brevo
// o la IA gastan dinero o envían correos: nunca deben correr sin sesión, así
// que no dependemos solo de RLS.
export async function requireAdmin() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user || !(await isAdmin())) throw new Error("No autorizado");
  return { supabase, user };
}

/** Solo URLs públicas de nuestro bucket "mailing" pueden ir al correo y a la IA. */
export function isMailingImageUrl(url: string): boolean {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  return (
    !!base && url.startsWith(`${base}/storage/v1/object/public/mailing/`)
  );
}
