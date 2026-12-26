import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { randomBytes } from "node:crypto";
import { isAdmin } from "@/lib/auth/member";
import { buildAuthUrl } from "@/lib/google/oauth";

// Inicia el flujo OAuth de Google. Solo para el admin autenticado.
export async function GET() {
  if (!(await isAdmin())) {
    return NextResponse.redirect(
      new URL("/admin/login", process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000"),
    );
  }

  const state = randomBytes(16).toString("hex");
  const cookieStore = await cookies();
  cookieStore.set("google_oauth_state", state, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 600, // 10 min
    path: "/",
  });

  return NextResponse.redirect(buildAuthUrl(state));
}
