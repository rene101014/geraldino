"use client";

import { startTransition, useActionState, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import type { ActionState } from "@/app/oficina/actions";

type Variant = React.ComponentProps<typeof Button>["variant"];

function Message({ state }: { state: ActionState }) {
  if (state.error) return <p role="alert" className="text-sm text-destructive">{state.error}</p>;
  if (state.ok) return <p role="status" className="text-sm text-muted-foreground">{state.ok}</p>;
  return null;
}

export function ActionForm({
  action,
  submit,
  children,
  className = "space-y-3",
  variant,
  goToJob,
}: {
  action: (prev: ActionState, fd: FormData) => Promise<ActionState>;
  submit: string;
  children?: React.ReactNode;
  className?: string;
  variant?: Variant;
  /** Al crear, abre el trabajo nuevo bajo esta ruta. */
  goToJob?: "/admin/oficina" | "/oficina";
}) {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const [state, run, pending] = useActionState(async (prev: ActionState, fd: FormData) => {
    const next = await action(prev, fd);
    if (goToJob && next.jobId) router.push(`${goToJob}/${next.jobId}`);
    if (next.ok) formRef.current?.reset();
    return next;
  }, {});
  return (
    // onSubmit en vez de action: así un error no borra lo escrito.
    <form
      className={className}
      onSubmit={(e) => {
        e.preventDefault();
        const form = e.currentTarget;
        formRef.current = form;
        const fd = new FormData(form);
        startTransition(() => run(fd));
      }}
    >
      {children}
      <Message state={state} />
      <Button type="submit" disabled={pending} variant={variant}>
        {pending ? "Un momento…" : submit}
      </Button>
    </form>
  );
}

// Botón de una sola acción. Con `confirm`, pide un segundo toque.
export function ActionButton({
  action,
  label,
  confirm,
  variant,
  size,
}: {
  action: () => Promise<ActionState>;
  label: string;
  confirm?: string;
  variant?: Variant;
  size?: "sm" | "default";
}) {
  const [state, setState] = useState<ActionState>({});
  const [armed, setArmed] = useState(false);
  const [pending, start] = useTransition();
  return (
    <div className="space-y-2">
      <Button
        type="button"
        variant={variant}
        size={size}
        disabled={pending}
        onBlur={() => setArmed(false)}
        onClick={() => {
          if (confirm && !armed) return setArmed(true);
          setArmed(false);
          start(async () => setState(await action()));
        }}
      >
        {pending ? "Un momento…" : armed ? confirm : label}
      </Button>
      <Message state={state} />
      {state.link ? (
        <input
          readOnly
          aria-label="Enlace de acceso"
          value={state.link}
          onFocus={(e) => e.currentTarget.select()}
          className="w-full rounded-md border border-border bg-background px-3 py-2 text-xs"
        />
      ) : null}
    </div>
  );
}
