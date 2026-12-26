import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { DriveHealth } from "@/lib/google/oauth";

// Aviso global del panel cuando la conexión con Google Drive dejó de servir.
// Sin ella, las galerías y selecciones de los clientes no cargan las fotos.
export function DriveHealthBanner({ health }: { health: DriveHealth }) {
  if (health !== "expired" && health !== "error") return null;

  return (
    <div className="mb-6 flex flex-col gap-3 rounded-lg border border-red-500/40 bg-red-500/10 p-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-start gap-3">
        <AlertTriangle className="mt-0.5 size-5 shrink-0 text-red-500" />
        <div>
          <p className="text-sm font-medium text-red-500">
            {health === "expired"
              ? "La conexión con Google Drive expiró"
              : "No se pudo verificar la conexión con Google Drive"}
          </p>
          <p className="text-xs text-muted-foreground">
            Las galerías y selecciones de tus clientes no cargarán las fotos
            hasta que vuelvas a conectar Drive.
          </p>
        </div>
      </div>
      <Button asChild size="sm" variant="destructive">
        <a href="/api/google/oauth/start">Reconectar Google Drive</a>
      </Button>
    </div>
  );
}
