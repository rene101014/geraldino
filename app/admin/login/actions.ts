"use server";

import { redirect } from "next/navigation";
import { after } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { requestAccessLink } from "@/lib/oficina/access-link";

export type LoginState = { error: string | null; sent?: boolean };

export async function signIn(
  _prevState: LoginState,
  formData: FormData,
): Promise<LoginState> {
  const email = String(formData.get("email") ?? "");
  const password = String(formData.get("password") ?? "");
  const next = String(formData.get("next") ?? "/admin");

  if (!email || !password) {
    return { error: "Ingresa tu email y contraseña." };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });

  if (error) {
    return { error: "Email o contraseña incorrectos." };
  }

  redirect(/^\/(admin|oficina|finanzas)(\/|$)/.test(next) ? next : "/admin");
}

// Responde igual exista o no el correo, y el envío va después de responder
// para que tampoco se note por el tiempo.
export async function forgotPassword(
  _prevState: LoginState,
  formData: FormData,
): Promise<LoginState> {
  const email = String(formData.get("email") ?? "");
  if (!email.includes("@")) return { error: "Escribe tu correo." };
  after(() =>
    requestAccessLink(email).catch((e) => console.error("[acceso]", e)),
  );
  return { error: null, sent: true };
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/admin/login");
}
