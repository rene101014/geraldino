import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import type { Database } from "@/types/database.types";

export type TeamMember = Database["public"]["Tables"]["team_members"]["Row"];

// Quién está usando el sitio y con qué rol. Tener sesión NO basta para ser
// administrador: hace falta una fila activa en team_members.
export const getMember = cache(async (): Promise<TeamMember | null> => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { data } = await createServiceClient()
    .from("team_members")
    .select("*")
    .eq("user_id", user.id)
    .eq("active", true)
    .maybeSingle();
  return data;
});

export async function isAdmin(): Promise<boolean> {
  return (await getMember())?.role === "admin";
}
