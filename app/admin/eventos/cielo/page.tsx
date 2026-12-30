import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { CieloApp } from "@/components/cielo/cielo-app";
import { getMember } from "@/lib/auth/member";

export const metadata: Metadata = {
  title: "Cielo · The Final Chapter",
  robots: { index: false, follow: false },
};

// Fuera del grupo (dashboard) para usar la pantalla completa en el teléfono.
// La protección real está en la base de datos: cada función cielo_* vuelve a
// exigir un admin activo.
export default async function CieloPage() {
  const member = await getMember();
  if (!member) redirect("/admin/login?next=/admin/eventos/cielo");
  if (member.role !== "admin") redirect("/oficina");
  return <CieloApp />;
}
