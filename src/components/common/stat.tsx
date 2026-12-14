import type { ReactNode } from "react";

export function Stat({ label, value, hint, accent }: { label: string; value: ReactNode; hint?: ReactNode; accent?: boolean }) {
  return (
    <div className="flex flex-col gap-1.5 bg-background px-5 py-4">
      <dt className="eyebrow">{label}</dt>
      <dd className={`tnum font-serif text-[1.7rem] leading-none tracking-tight ${accent ? "text-gold" : ""}`}>{value}</dd>
      {hint && <dd className="text-xs text-muted-foreground">{hint}</dd>}
    </div>
  );
}

export function StatRow({ children }: { children: ReactNode }) {
  return <dl className="grid grid-cols-2 gap-px border bg-border lg:grid-cols-4">{children}</dl>;
}
