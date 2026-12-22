import type { Tables } from "@/types/database.types";

// Tipos y constantes que comparten el servidor y el navegador (sin imports de servidor).

export type ChatMessage = {
  role: "user" | "assistant";
  text: string;
  images?: string[];
  at: string;
};

export type MailBrand = Tables<"mail_brands">;
export type MailDraft = Omit<Tables<"mail_drafts">, "messages"> & {
  messages: ChatMessage[];
};

export const DRAFT_STATUS_LABELS: Record<string, string> = {
  borrador: "Borrador",
  programada: "Programada",
  enviada: "Enviada",
};
