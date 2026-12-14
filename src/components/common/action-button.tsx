"use client";

import { useTransition, type ReactNode } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import type { ActionResult } from "@/lib/auth/action";

/** Button that runs a bound server action, optionally after a confirm prompt, and toasts the result. */
export function ActionButton({
  action,
  children,
  confirm,
  variant = "ghost",
  size = "sm",
  className,
  "aria-label": ariaLabel,
}: {
  action: () => Promise<ActionResult>;
  children: ReactNode;
  confirm?: string;
  variant?: "ghost" | "outline" | "default" | "destructive" | "secondary" | "link";
  size?: "sm" | "default" | "xs" | "icon" | "icon-sm";
  className?: string;
  "aria-label"?: string;
}) {
  const [pending, start] = useTransition();
  return (
    <Button
      type="button"
      variant={variant}
      size={size}
      className={className}
      aria-label={ariaLabel}
      disabled={pending}
      onClick={() => {
        if (confirm && !window.confirm(confirm)) return;
        start(async () => {
          const r = await action();
          if (r.ok) toast.success(r.message ?? "Done.");
          else toast.error(r.error);
        });
      }}
    >
      {children}
    </Button>
  );
}
