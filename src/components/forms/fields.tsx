import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/utils";

// Lightweight native form controls styled to match the design system. Native
// elements keep server-action forms progressive and keyboard-accessible.

export const controlClass =
  "h-8 w-full rounded-[var(--radius)] border border-input bg-transparent px-2.5 text-sm outline-none transition-colors placeholder:text-muted-foreground/70 focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30 disabled:opacity-50 dark:bg-input/20";

export function NativeSelect({ className, children, ...props }: ComponentProps<"select">) {
  return (
    <select className={cn(controlClass, "cursor-pointer pr-7", className)} {...props}>
      {children}
    </select>
  );
}

export function TextInput({ className, ...props }: ComponentProps<"input">) {
  return <input className={cn(controlClass, className)} {...props} />;
}

export function TextArea({ className, ...props }: ComponentProps<"textarea">) {
  return <textarea className={cn(controlClass, "h-auto min-h-20 py-2", className)} {...props} />;
}

export function Field({ label, htmlFor, hint, children, className }: { label: string; htmlFor: string; hint?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <label htmlFor={htmlFor} className="text-xs font-medium text-foreground/80">{label}</label>
      {children}
      {hint && <p className="text-[0.7rem] text-muted-foreground">{hint}</p>}
    </div>
  );
}

export function CheckRow({ id, label, count, ...props }: ComponentProps<"input"> & { id: string; label: string; count?: number }) {
  return (
    <label htmlFor={id} className="flex cursor-pointer items-center gap-2 py-0.5 text-[0.8rem] text-foreground/85 hover:text-foreground has-disabled:cursor-default has-disabled:opacity-45">
      <input id={id} type="checkbox" className="size-3.5 accent-[var(--gold)]" {...props} />
      <span className="flex-1">{label}</span>
      {count !== undefined && <span className="tnum text-[0.7rem] text-muted-foreground">{count}</span>}
    </label>
  );
}
