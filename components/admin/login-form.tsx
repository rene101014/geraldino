"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { forgotPassword, signIn, type LoginState } from "@/app/admin/login/actions";

const initialState: LoginState = { error: null };

export function LoginForm({ next }: { next: string }) {
  const [state, formAction, pending] = useActionState(signIn, initialState);

  const [forgot, forgotAction, sending] = useActionState(
    forgotPassword,
    initialState,
  );

  return (
    <form action={formAction} className="space-y-5">
      <input type="hidden" name="next" value={next} />

      <div className="space-y-2">
        <Label htmlFor="email">Email</Label>
        <Input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          required
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor="password">Contraseña</Label>
        <Input
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
        />
      </div>

      {state.error ? (
        <p className="text-sm text-destructive" role="alert">
          {state.error}
        </p>
      ) : null}

      <Button type="submit" className="w-full" disabled={pending}>
        {pending ? "Entrando…" : "Entrar"}
      </Button>

      <Button
        type="submit"
        variant="link"
        className="w-full"
        formAction={forgotAction}
        formNoValidate
        disabled={sending}
      >
        {sending ? "Enviando…" : "¿Olvidaste tu clave?"}
      </Button>
      {forgot.error ? (
        <p className="text-sm text-destructive" role="alert">
          {forgot.error}
        </p>
      ) : null}
      {forgot.sent ? (
        <p className="text-sm text-muted-foreground" role="status">
          Si ese correo tiene cuenta, te llegará un enlace para crear una clave
          nueva.
        </p>
      ) : null}
    </form>
  );
}
