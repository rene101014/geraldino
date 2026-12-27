"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  ArrowLeft,
  ImagePlus,
  Loader2,
  Monitor,
  RefreshCw,
  Send,
  Smartphone,
  Trash2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { createClient } from "@/lib/supabase/client";
import { storagePublicUrl } from "@/lib/storage/public-url";
import { DRAFT_STATUS_LABELS, type MailBrand, type MailDraft } from "@/lib/mailing/shared";
import type { BrevoList, CampaignStats } from "@/lib/mailing/brevo";
import {
  deleteDraft,
  getLists,
  getStatsAction,
  scheduleAction,
  sendNowAction,
  sendTestAction,
} from "@/app/admin/(dashboard)/mailing/actions";

const EJEMPLOS = [
  "Oferta de mesas para la fiesta del 31: 10% de descuento solo para quien reciba el correo, válido hasta el 28. El botón va a WhatsApp.",
  "Recordatorio de que la fiesta es mañana, quedan pocas boletas.",
  "Anuncio de la próxima fiesta con el flyer que te subo.",
];

export function MailingStudio({ draft: initial, brand }: { draft: MailDraft; brand: MailBrand }) {
  const router = useRouter();
  const [draft, setDraft] = useState(initial);
  const [text, setText] = useState("");
  const [images, setImages] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [progress, setProgress] = useState(0);
  const [seconds, setSeconds] = useState(0);
  const [view, setView] = useState<"desktop" | "mobile">("desktop");
  const chatEnd = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const editable = draft.status === "borrador";

  useEffect(() => {
    chatEnd.current?.scrollIntoView({ behavior: "smooth" });
  }, [draft.messages.length, generating]);

  useEffect(() => {
    if (!generating) return;
    const t = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [generating]);

  async function uploadImages(files: FileList | null) {
    if (!files?.length) return;
    setUploading(true);
    try {
      const supabase = createClient();
      for (const file of Array.from(files).slice(0, 6 - images.length)) {
        const ext = (file.name.split(".").pop() || "jpg").toLowerCase();
        const path = `${draft.id}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
        const { error } = await supabase.storage
          .from("mailing")
          .upload(path, file, { contentType: file.type, upsert: false });
        if (error) throw new Error(error.message);
        const url = storagePublicUrl("mailing", path);
        setImages((prev) => [...prev, url]);
      }
    } catch (err) {
      toast.error(`No se pudo subir la imagen: ${err instanceof Error ? err.message : ""}`);
    } finally {
      setUploading(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  }

  async function submit() {
    const pedido = text.trim();
    if (!pedido || generating) return;
    setGenerating(true);
    setProgress(0);
    setSeconds(0);
    // Mostramos el mensaje enseguida; si falla, lo devolvemos al cuadro de texto.
    const optimistic = [
      ...draft.messages,
      { role: "user" as const, text: pedido, images, at: new Date().toISOString() },
    ];
    setDraft((d) => ({ ...d, messages: optimistic }));
    setText("");
    const sentImages = images;
    setImages([]);

    const restore = () => {
      setDraft((d) => ({ ...d, messages: optimistic.slice(0, -1) }));
      setText(pedido);
      setImages(sentImages);
    };

    try {
      const res = await fetch(`/api/admin/mailing/${draft.id}/chat`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text: pedido, images: sentImages }),
      });
      if (!res.ok || !res.body) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j.error ?? `Error ${res.status}`);
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let finished = false;
      while (!finished) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.trim()) continue;
          const ev = JSON.parse(line);
          if (ev.type === "progress") setProgress(ev.chars);
          else if (ev.type === "error") throw new Error(ev.message);
          else if (ev.type === "done") {
            setDraft(ev.draft as MailDraft);
            finished = true;
          }
        }
      }
      if (!finished) throw new Error("Se cortó la conexión antes de terminar. Inténtalo otra vez.");
    } catch (err) {
      restore();
      toast.error(err instanceof Error ? err.message : "Algo falló");
    } finally {
      setGenerating(false);
    }
  }

  return (
    <div className="-m-4 flex h-dvh flex-col md:-m-8">
      {/* Encabezado */}
      <div className="flex flex-wrap items-center gap-3 border-b border-border bg-card px-6 py-3">
        <Button asChild variant="ghost" size="sm">
          <Link href="/admin/mailing">
            <ArrowLeft className="size-4" />
          </Link>
        </Button>
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium">{draft.title}</p>
          <p className="truncate text-xs text-muted-foreground">
            {brand.name} · IA: ~US${Number(draft.ai_cost_usd).toFixed(2)}
          </p>
        </div>
        <Badge variant={draft.status === "enviada" ? "default" : "secondary"}>
          {DRAFT_STATUS_LABELS[draft.status] ?? draft.status}
        </Badge>
        <DeleteButton id={draft.id} />
      </div>

      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        {/* Chat */}
        <div className="flex min-h-0 flex-col border-border lg:w-[420px] lg:border-r">
          <div className="flex-1 space-y-4 overflow-y-auto p-5">
            {draft.messages.length === 0 && (
              <div className="space-y-3 text-sm text-muted-foreground">
                <p>
                  Cuéntame qué correo quieres para <strong>{brand.name}</strong>: de qué evento u
                  oferta se trata, precios, fechas, a dónde lleva el botón… Si tienes el flyer, súbelo.
                </p>
                <p>Por ejemplo:</p>
                {EJEMPLOS.map((e) => (
                  <button
                    key={e}
                    type="button"
                    onClick={() => setText(e)}
                    className="block w-full rounded-md border border-border p-3 text-left transition-colors hover:bg-muted"
                  >
                    {e}
                  </button>
                ))}
              </div>
            )}
            {draft.messages.map((m, i) => (
              <div key={i} className={m.role === "user" ? "flex justify-end" : "flex"}>
                <div
                  className={
                    m.role === "user"
                      ? "max-w-[85%] rounded-2xl rounded-br-sm bg-primary px-4 py-2.5 text-sm text-primary-foreground"
                      : "max-w-[85%] rounded-2xl rounded-bl-sm bg-muted px-4 py-2.5 text-sm"
                  }
                >
                  <p className="whitespace-pre-wrap">{m.text}</p>
                  {m.images && m.images.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {m.images.map((u) => (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img key={u} src={u} alt="" className="size-14 rounded object-cover" />
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))}
            {generating && (
              <div className="flex">
                <div className="flex items-center gap-2 rounded-2xl rounded-bl-sm bg-muted px-4 py-2.5 text-sm text-muted-foreground">
                  <Loader2 className="size-4 animate-spin" />
                  {progress > 0
                    ? `Diseñando el correo… ${seconds}s`
                    : `Pensando… ${seconds}s`}
                </div>
              </div>
            )}
            <div ref={chatEnd} />
          </div>

          {editable ? (
            <div className="border-t border-border p-3">
              {images.length > 0 && (
                <div className="mb-2 flex flex-wrap gap-2">
                  {images.map((u) => (
                    <div key={u} className="relative">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={u} alt="" className="size-14 rounded object-cover" />
                      <button
                        type="button"
                        onClick={() => setImages((p) => p.filter((x) => x !== u))}
                        className="absolute -right-1.5 -top-1.5 rounded-full bg-background p-0.5 shadow"
                        aria-label="Quitar imagen"
                      >
                        <X className="size-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
              <Textarea
                value={text}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                    e.preventDefault();
                    submit();
                  }
                }}
                placeholder={
                  draft.html
                    ? "Pide un cambio: «quita el código», «ponle fecha límite el 28»…"
                    : "¿Qué correo quieres?"
                }
                rows={3}
                disabled={generating}
                className="resize-none"
              />
              <div className="mt-2 flex items-center gap-2">
                <input
                  ref={fileInput}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  multiple
                  hidden
                  onChange={(e) => uploadImages(e.target.files)}
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={uploading || generating || images.length >= 6}
                  onClick={() => fileInput.current?.click()}
                >
                  {uploading ? <Loader2 className="size-4 animate-spin" /> : <ImagePlus className="size-4" />}
                  Imagen
                </Button>
                <span className="flex-1 text-xs text-muted-foreground">⌘ + Enter para enviar</span>
                <Button type="button" size="sm" onClick={submit} disabled={generating || !text.trim()}>
                  {generating ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
                  Enviar
                </Button>
              </div>
            </div>
          ) : (
            <p className="border-t border-border p-4 text-sm text-muted-foreground">
              Este correo ya está {draft.status === "enviada" ? "enviado" : "programado"}. Para otro,
              crea un correo nuevo.
            </p>
          )}
        </div>

        {/* Vista previa + envío */}
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto bg-muted/40">
          <div className="flex flex-wrap items-center gap-3 border-b border-border bg-card px-5 py-3">
            <div className="min-w-0 flex-1 text-sm">
              <p className="truncate">
                <span className="text-muted-foreground">Asunto: </span>
                <strong>{draft.subject ?? "—"}</strong>
              </p>
              <p className="truncate text-muted-foreground">{draft.preview_text ?? ""}</p>
            </div>
            <div className="flex rounded-md border border-border">
              <Button
                type="button"
                variant={view === "desktop" ? "secondary" : "ghost"}
                size="sm"
                onClick={() => setView("desktop")}
                aria-label="Vista de computadora"
              >
                <Monitor className="size-4" />
              </Button>
              <Button
                type="button"
                variant={view === "mobile" ? "secondary" : "ghost"}
                size="sm"
                onClick={() => setView("mobile")}
                aria-label="Vista de celular"
              >
                <Smartphone className="size-4" />
              </Button>
            </div>
          </div>

          <div className="flex flex-1 justify-center p-5">
            {draft.html ? (
              <iframe
                title="Vista previa del correo"
                srcDoc={draft.html}
                sandbox="allow-popups allow-popups-to-escape-sandbox"
                className="h-[80vh] rounded-lg border border-border bg-white shadow-sm transition-all"
                style={{ width: view === "desktop" ? 680 : 390, maxWidth: "100%" }}
              />
            ) : (
              <p className="self-center text-sm text-muted-foreground">
                Aquí vas a ver el correo en cuanto se lo pidas a la IA.
              </p>
            )}
          </div>

          {draft.html && (
            <SendPanel
              draft={draft}
              brand={brand}
              onChanged={() => router.refresh()}
              onStatus={(status) => setDraft((d) => ({ ...d, status }))}
            />
          )}
        </div>
      </div>
    </div>
  );
}

function DeleteButton({ id }: { id: string }) {
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  return (
    <>
      <Button variant="ghost" size="sm" onClick={() => setOpen(true)} aria-label="Borrar correo">
        <Trash2 className="size-4" />
      </Button>
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Borrar este correo?</AlertDialogTitle>
            <AlertDialogDescription>
              Se borra del panel con su conversación. Si ya está en Brevo, allá no se toca.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction disabled={pending} onClick={() => start(() => deleteDraft(id))}>
              Borrar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function SendPanel({
  draft,
  brand,
  onChanged,
  onStatus,
}: {
  draft: MailDraft;
  brand: MailBrand;
  onChanged: () => void;
  onStatus: (s: string) => void;
}) {
  const [lists, setLists] = useState<BrevoList[] | null>(null);
  const [listsError, setListsError] = useState<string | null>(null);
  const [listId, setListId] = useState<number | null>(draft.list_id ?? brand.default_list_id);
  const [testTo, setTestTo] = useState(brand.test_email ?? "");
  const [when, setWhen] = useState("");
  const [confirm, setConfirm] = useState<null | "now" | "schedule">(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [stats, setStats] = useState<CampaignStats | null>(null);
  const editable = draft.status === "borrador";

  useEffect(() => {
    if (!editable) return;
    getLists(brand.id).then((r) => {
      if (r.ok) setLists(r.data ?? []);
      else setListsError(r.error);
    });
  }, [brand.id, editable]);

  async function loadStats() {
    setBusy("stats");
    const r = await getStatsAction(draft.id);
    setBusy(null);
    if (r.ok) setStats(r.data ?? null);
    else toast.error(r.error);
  }

  useEffect(() => {
    if (editable || !draft.brevo_campaign_id) return;
    getStatsAction(draft.id).then((r) => {
      if (r.ok) setStats(r.data ?? null);
      else toast.error(r.error);
    });
  }, [editable, draft.id, draft.brevo_campaign_id]);

  const list = lists?.find((l) => l.id === listId);

  async function run(kind: "test" | "now" | "schedule") {
    if (!listId) return toast.error("Elige la lista.");
    setBusy(kind);
    const r =
      kind === "test"
        ? await sendTestAction(
            draft.id,
            listId,
            testTo.split(/[,\s]+/).filter(Boolean),
          )
        : kind === "now"
          ? await sendNowAction(draft.id, listId)
          : await scheduleAction(draft.id, listId, new Date(when).toISOString());
    setBusy(null);
    setConfirm(null);
    if (!r.ok) return toast.error(r.error);
    if (kind === "test") toast.success(`Prueba enviada a ${testTo}. Revisa tu bandeja.`);
    if (kind === "now") {
      toast.success("¡Enviado! Brevo lo está repartiendo.");
      onStatus("enviada");
    }
    if (kind === "schedule") {
      toast.success("Programado.");
      onStatus("programada");
    }
    onChanged();
  }

  if (!editable) {
    return (
      <div className="border-t border-border bg-card p-5">
        <div className="flex items-center justify-between">
          <p className="text-sm font-medium">Resultados en Brevo</p>
          <Button variant="outline" size="sm" onClick={loadStats} disabled={busy === "stats"}>
            <RefreshCw className={`size-4 ${busy === "stats" ? "animate-spin" : ""}`} /> Actualizar
          </Button>
        </div>
        {stats ? (
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
            <Stat label="Enviados" value={stats.sent} />
            <Stat label="Entregados" value={stats.delivered} />
            <Stat label="Abrieron" value={stats.uniqueViews} pct={stats.delivered} />
            <Stat label="Clic" value={stats.uniqueClicks} pct={stats.delivered} />
            <Stat label="Bajas" value={stats.unsubscriptions} />
          </div>
        ) : (
          <p className="mt-3 text-sm text-muted-foreground">
            {draft.status === "programada"
              ? "Todavía no sale. Los números aparecen cuando Brevo lo envíe."
              : "Cargando…"}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4 border-t border-border bg-card p-5">
      <div className="grid gap-4 md:grid-cols-2">
        <label className="block text-sm">
          <span className="font-medium">Lista de Brevo</span>
          {listsError ? (
            <p className="mt-1 text-destructive">{listsError}</p>
          ) : (
            <select
              className="mt-1 h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
              value={listId ?? ""}
              onChange={(e) => setListId(Number(e.target.value) || null)}
              disabled={!lists}
            >
              {!lists && <option>Cargando listas…</option>}
              {lists && <option value="">Elige una lista</option>}
              {lists?.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name} ({l.totalSubscribers} contactos)
                </option>
              ))}
            </select>
          )}
        </label>
        <label className="block text-sm">
          <span className="font-medium">Correo para la prueba</span>
          <div className="mt-1 flex gap-2">
            <Input value={testTo} onChange={(e) => setTestTo(e.target.value)} placeholder="tu@correo.com" />
            <Button
              variant="outline"
              onClick={() => run("test")}
              disabled={!!busy || !listId || !testTo}
            >
              {busy === "test" && <Loader2 className="size-4 animate-spin" />} Prueba
            </Button>
          </div>
        </label>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <Button onClick={() => setConfirm("now")} disabled={!!busy || !listId}>
          <Send className="size-4" /> Enviar ya
        </Button>
        <span className="pb-2 text-sm text-muted-foreground">o</span>
        <label className="text-sm">
          <span className="block text-xs text-muted-foreground">Programar para</span>
          <Input
            type="datetime-local"
            value={when}
            onChange={(e) => setWhen(e.target.value)}
            className="mt-1 w-auto"
          />
        </label>
        <Button
          variant="outline"
          onClick={() => setConfirm("schedule")}
          disabled={!!busy || !listId || !when}
        >
          Programar
        </Button>
      </div>

      <AlertDialog open={!!confirm} onOpenChange={(o) => !o && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirm === "now" ? "¿Enviar ahora?" : "¿Programar el envío?"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              «{draft.subject}» le va a llegar a la lista <strong>{list?.name ?? listId}</strong>
              {list ? ` (${list.totalSubscribers} contactos)` : ""}
              {confirm === "schedule" && when
                ? ` el ${new Date(when).toLocaleString("es-DO", { dateStyle: "full", timeStyle: "short" })}`
                : " de inmediato"}
              . Después no se puede cambiar el correo.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={!!busy}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={!!busy}
              onClick={(e) => {
                e.preventDefault();
                run(confirm === "now" ? "now" : "schedule");
              }}
            >
              {busy && <Loader2 className="size-4 animate-spin" />}
              {confirm === "now" ? "Sí, enviar" : "Sí, programar"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function Stat({ label, value, pct }: { label: string; value: number; pct?: number }) {
  return (
    <div className="rounded-md border border-border p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-xl font-semibold tabular-nums">{value}</p>
      {pct ? <p className="text-xs text-muted-foreground">{((value / pct) * 100).toFixed(1)}%</p> : null}
    </div>
  );
}
