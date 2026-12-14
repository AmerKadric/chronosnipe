"use client";

import { useActionState } from "react";
import { sendMagicLink } from "@/app/actions/auth";
import { Field, TextInput } from "@/components/forms/fields";
import { Button } from "@/components/ui/button";

export function LoginForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState(sendMagicLink, null);
  if (state?.ok) {
    return (
      <div role="status" className="border-l-2 border-gold bg-surface px-4 py-3 text-sm">
        {state.message} The link expires after a short time and works once.
      </div>
    );
  }
  return (
    <form action={action} className="grid gap-4">
      <input type="hidden" name="next" value={next} />
      <Field label="Email" htmlFor="login-email">
        <TextInput id="login-email" name="email" type="email" autoComplete="email" required maxLength={254} />
      </Field>
      {state && !state.ok && <p role="alert" className="text-xs text-negative">{state.error}</p>}
      <Button type="submit" disabled={pending}>{pending ? "Sending…" : "Email me a sign-in link"}</Button>
    </form>
  );
}
