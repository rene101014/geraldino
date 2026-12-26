import { NextResponse } from "next/server";
import { checkDriveHealth } from "@/lib/google/oauth";

// Google caduca los refresh tokens que pasan 6 meses sin usarse. Vercel Cron
// llama aquí cada lunes (ver vercel.json) para que la conexión con Drive siga
// viva aunque nadie abra el panel ni una galería en mucho tiempo.
//
// Es pública a propósito: no recibe datos, no devuelve tokens y solo contacta
// a Google si el access token guardado ya venció (como mucho, una vez por hora).
export const dynamic = "force-dynamic";

export async function GET() {
  const health = await checkDriveHealth();
  if (health === "expired" || health === "error") {
    console.error(`[google-keepalive] conexión con Drive: ${health}`);
    return NextResponse.json({ ok: false }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
