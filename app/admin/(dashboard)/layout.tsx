import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getMember } from "@/lib/auth/member";
import { AdminSidebar } from "@/components/admin/admin-sidebar";
import { DriveHealthBanner } from "@/components/admin/drive-health-banner";
import { APP_USER_AGENT } from "@/lib/admin/nav";
import { checkDriveHealth } from "@/lib/google/oauth";

export default async function AdminDashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // El middleware ya protege /admin/**; esta comprobación es defensa en
  // profundidad por si este layout se alcanza sin pasar por el middleware.
  if (!user) {
    redirect("/admin/login");
  }

  // El equipo (camarógrafo, editor) tiene su propio espacio.
  if ((await getMember())?.role !== "admin") {
    redirect("/oficina");
  }

  const driveHealth = await checkDriveHealth(supabase);

  const inApp = (await headers()).get("user-agent")?.includes(APP_USER_AGENT);

  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      {inApp ? null : <AdminSidebar />}
      <main className="min-w-0 flex-1 bg-background p-4 md:overflow-y-auto md:p-8">
        <DriveHealthBanner health={driveHealth} />
        {children}
      </main>
    </div>
  );
}
