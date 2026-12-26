import { createServiceClient } from "@/lib/supabase/service";
import { getSiteUrl } from "@/lib/seo/site-url";
import { sendNotice } from "@/lib/oficina/notify";

const COOLDOWN_MS = 5 * 60_000;

// Enlace de un solo uso para que alguien del equipo cree o cambie su clave.
// Nadie más llega a conocerla. Lo verifica /admin/set-password.
export async function createAccessLink(email: string): Promise<string> {
  const { data, error } = await createServiceClient().auth.admin.generateLink({
    type: "recovery",
    email,
  });
  if (error || !data.properties) {
    throw new Error(error?.message ?? "Supabase no generó el enlace");
  }
  return `/admin/set-password?token_hash=${data.properties.hashed_token}`;
}

export async function mailAccessLink(
  member: { name: string; email: string },
  isNew: boolean,
): Promise<boolean> {
  const path = await createAccessLink(member.email);
  return sendNotice({
    to: member.email,
    subject: isNew ? "Tu acceso a la oficina de Geraldino" : "Crea una clave nueva",
    lines: [
      `Hola, ${member.name}.`,
      isNew
        ? "Ya tienes tu espacio en la oficina de Geraldino. Crea tu clave para entrar."
        : "Usa este botón para crear una clave nueva. Si no la pediste, ignora este correo.",
      `Este enlace vence pronto. Si ya no sirve, pide otro en ${getSiteUrl()}/admin/login con "¿Olvidaste tu clave?".`,
    ],
    button: { label: "Crear mi clave", path },
  });
}

// Pedido desde la pantalla de acceso. Nunca revela si el correo existe.
export async function requestAccessLink(email: string): Promise<void> {
  const db = createServiceClient();
  const cutoff = new Date(Date.now() - COOLDOWN_MS).toISOString();
  // El update condicional reserva el turno: dos pedidos a la vez mandan uno.
  const { data: member } = await db
    .from("team_members")
    .update({ last_link_at: new Date().toISOString() })
    .eq("email", email.trim().toLowerCase())
    .eq("active", true)
    .or(`last_link_at.is.null,last_link_at.lt.${cutoff}`)
    .select("name, email")
    .maybeSingle();
  if (member) await mailAccessLink(member, false);
}
