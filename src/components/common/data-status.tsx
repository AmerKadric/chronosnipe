import type { DataFreshness } from "@/lib/domain/types";
import { formatDateTime, formatRelative } from "@/lib/format";
import { cn } from "@/lib/utils";

const LABEL: Record<DataFreshness, string> = { live: "Live", cached: "Cached", stale: "Stale", unavailable: "Unavailable", demo: "Demo data" };
const DOT: Record<DataFreshness, string> = { live: "bg-positive", cached: "bg-gold", stale: "bg-negative/80", unavailable: "bg-muted-foreground", demo: "bg-chart-3" };

export function FreshnessLabel({ freshness, checkedAt, className }: { freshness: DataFreshness; checkedAt?: string | null; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 text-xs text-muted-foreground", className)} title={checkedAt ? `Last checked ${formatDateTime(checkedAt)}` : undefined}>
      <span aria-hidden className={cn("size-1.5 rounded-full", DOT[freshness])} />
      {LABEL[freshness]}
      {checkedAt && <span className="text-muted-foreground/70">· {formatRelative(checkedAt)}</span>}
    </span>
  );
}

/** Small inline label used next to numbers derived from demonstration data. */
export function DemoTag({ show = true }: { show?: boolean }) {
  if (!show) return null;
  return <span className="ml-1.5 align-middle text-[0.62rem] font-medium tracking-wider text-chart-3 uppercase">Demo</span>;
}
