"use client";

import { useActionState, useEffect, type ReactNode } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import type { ActionResult } from "@/lib/auth/action";

/** Form bound to a server action; toasts the result and calls onDone on success. */
export function ActionForm({
  action,
  children,
  submitLabel,
  onDone,
  className,
}: {
  action: (prev: ActionResult | null, form: FormData) => Promise<ActionResult>;
  children: ReactNode;
  submitLabel: string;
  onDone?: () => void;
  className?: string;
}) {
  const [state, formAction, pending] = useActionState(action, null);
  useEffect(() => {
    if (!state) return;
    if (state.ok) {
      toast.success(state.message ?? "Saved.");
      onDone?.();
    } else toast.error(state.error);
  }, [state, onDone]);
  return (
    <form action={formAction} className={className ?? "grid gap-4"}>
      {children}
      {state && !state.ok && <p role="alert" className="text-xs text-negative">{state.error}</p>}
      <div className="flex justify-end">
        <Button type="submit" disabled={pending}>{pending ? "Saving…" : submitLabel}</Button>
      </div>
    </form>
  );
}
