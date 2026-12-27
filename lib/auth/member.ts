import { cache } from "react";
import { headers } from "next/headers";
import { bearer, createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import type { Database } from "@/types/database.types";

export type TeamMember = Database["public"]["Tables"]["team_members"]["Row"];

// Quién está usando el sitio y con qué rol. Tener sesión NO basta para ser
// administrador: hace falta una fila activa en team_members.
export const getMember = cache(async (): Promise<TeamMember | null> => {
  // La app manda su sesión en la cabecera; el navegador, en cookies. Si viene
  // cabecera manda ella: una inválida no cae de vuelta en las cookies.
  const token = bearer((await headers()).get("authorization"));
  const {
    data: { user },
  } = token
    ? await createServiceClient().auth.getUser(token)
    : await (await createClient()).auth.getUser();
  if (!user) return null;

  const { data } = await createServiceClient()
    .from("team_members")
    .select("*")
    .eq("user_id", user.id)
    .eq("active", true)
    .maybeSingle();
  return data;
});

/** René o quien lleva las finanzas. */
export async function isFinance(): Promise<boolean> {
  const role = (await getMember())?.role;
  return role === "admin" || role === "finanzas";
}

export async function isAdmin(): Promise<boolean> {
  return (await getMember())?.role === "admin";
}
