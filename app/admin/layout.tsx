import { Toaster } from "@/components/ui/sonner";
import { ADMIN_THEME } from "@/lib/admin/theme";

export default function AdminRootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div style={ADMIN_THEME} className="min-h-screen bg-background text-foreground">
      {children}
      <Toaster />
    </div>
  );
}
