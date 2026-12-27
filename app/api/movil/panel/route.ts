import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { appMember, fail, noSession } from "@/lib/oficina/movil";
import { NO_PERMISSION } from "@/lib/oficina/shared";

// Abre el panel web dentro de la app sin pedir la clave otra vez. Crea una
// sesión aparte para el navegador: compartir la de la app haría que, al
// renovarse una, Supabase cerrara la otra. Exige la cabecera de la app, así que
// un enlace de fuera no puede dispararla.
export async function GET(request: Request) {
  const me = await appMember(request);
  if (!me) return noSession();
  if (me.role !== "admin") return fail(NO_PERMISSION, 403);

  const url = new URL(request.url);
  const to = url.searchParams.get("to") ?? "/admin";
  if (!/^\/admin(\/[\w-]+)*$/.test(to)) return fail("Esa página no existe.", 400);

  const { data, error } = await createServiceClient().auth.admin.generateLink({
    type: "magiclink",
    email: me.email,
  });
  const token = data?.properties?.hashed_token;
  if (error || !token) {
    console.error("[movil] panel:", error?.message);
    return fail("No se pudo abrir el panel. Intenta de nuevo.", 502);
  }
  const { data: session, error: verifyError } = await (await createClient()).auth.verifyOtp({
    type: "email",
    token_hash: token,
  });
  if (verifyError || session.user?.id !== me.user_id) {
    console.error("[movil] panel:", verifyError?.message ?? "otra cuenta");
    return fail("No se pudo abrir el panel. Intenta de nuevo.", 502);
  }
  const response = NextResponse.redirect(new URL(to, url), 303);
  response.headers.set("Cache-Control", "no-store");
  return response;
}
