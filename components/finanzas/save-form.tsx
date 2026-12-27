"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import type { SaveState } from "@/app/finanzas/actions";

// Al guardar datos existentes, la página debe darle `key={updated_at}` para que
// los campos se rehagan con lo que quedó guardado.
export function SaveForm({
  action,
  submit,
  children,
  goTo,
  resetOnSave = false,
}: {
  action: (fd: FormData) => Promise<SaveState>;
  submit: string;
  children: React.ReactNode;
  /** Al crear, abre `${goTo}/<id>`. */
  goTo?: string;
  resetOnSave?: boolean;
}) {
  const router = useRouter();
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const fd = new FormData(form);
        start(async () => {
          const res = await action(fd);
          setError(res.error);
          if (res.error) return;
          toast.success(res.ok);
          if (resetOnSave) form.reset();
          if (goTo && res.id) router.push(`${goTo}/${res.id}`);
        });
      }}
    >
      {children}
      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
      <Button type="submit" disabled={pending}>{pending ? "Guardando…" : submit}</Button>
    </form>
  );
}
