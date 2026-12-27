"use client";

import { toast } from "sonner";
import { Button } from "@/components/ui/button";

export function ShareInvoice({ path, message }: { path: string; message: string }) {
  const url = () => `${window.location.origin}${path}`;
  return (
    <div className="flex flex-wrap gap-2">
      <Button asChild><a href={path} target="_blank" rel="noreferrer">Ver e imprimir</a></Button>
      <Button variant="outline" onClick={() => window.open(`https://wa.me/?text=${encodeURIComponent(`${message} ${url()}`)}`, "_blank", "noopener")}>
        Enviar por WhatsApp
      </Button>
      <Button
        variant="outline"
        onClick={() => navigator.clipboard.writeText(url()).then(() => toast.success("Enlace copiado"), () => toast.error("No se pudo copiar"))}
      >
        Copiar enlace
      </Button>
    </div>
  );
}
