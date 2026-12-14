"use client";

import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { ActionForm } from "@/components/watch/action-form";
import type { ActionResult } from "@/lib/auth/action";

/** A trigger button that opens a dialog holding a server-action form. */
export function FormDialog({
  trigger,
  triggerVariant = "outline",
  title,
  description,
  action,
  submitLabel,
  children,
  wide,
}: {
  trigger: ReactNode;
  triggerVariant?: "outline" | "default" | "ghost";
  title: string;
  description?: string;
  action: (prev: ActionResult | null, form: FormData) => Promise<ActionResult>;
  submitLabel: string;
  children: ReactNode;
  wide?: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant={triggerVariant} size="sm" />}>{trigger}</DialogTrigger>
      <DialogContent className={wide ? "max-h-[90dvh] overflow-y-auto sm:max-w-2xl" : "max-h-[90dvh] overflow-y-auto"}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        <ActionForm action={action} submitLabel={submitLabel} onDone={() => setOpen(false)}>{children}</ActionForm>
      </DialogContent>
    </Dialog>
  );
}
