import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";

// Las funciones cielo_* no están en types/database.types.ts (se genera desde
// Supabase), así que aquí se usa el cliente sin ese tipado.
let cliente: SupabaseClient | null = null;
export const supabaseCielo = () =>
  (cliente ??= createClient() as unknown as SupabaseClient);

export class ErrorCielo extends Error {
  constructor(
    mensaje: string,
    readonly tipo: "conflicto" | "red" | "validacion" | "acceso",
  ) {
    super(mensaje);
  }
}

export async function llamar<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error, status } = await supabaseCielo().rpc(fn, args);
  if (!error) return data as T;
  if (error.code === "P0001") {
    const conflicto = error.message.startsWith("CONFLICTO: ");
    throw new ErrorCielo(
      error.message.replace("CONFLICTO: ", ""),
      conflicto ? "conflicto" : "validacion",
    );
  }
  if (error.code === "42501" || status === 401) {
    throw new ErrorCielo("Tu sesión venció o no tienes acceso. Vuelve a entrar.", "acceso");
  }
  if (error.code === "23505") {
    throw new ErrorCielo("Otra persona guardó al mismo tiempo. Revisa los datos.", "conflicto");
  }
  throw new ErrorCielo(
    "Sin conexión. No sabemos si se guardó: toca otra vez cuando vuelva la señal. No se registrará dos veces.",
    "red",
  );
}
