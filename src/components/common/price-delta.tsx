import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import { formatPct } from "@/lib/format";
import { cn } from "@/lib/utils";

/**
 * Percentage change for a PRICE. For buyers, a falling price is favourable,
 * so decreases are green and increases red.
 */
export function PriceDelta({ pct, className, label }: { pct: number | null; className?: string; label?: string }) {
  if (pct === null) return <span className={cn("text-xs text-muted-foreground", className)}>No change data</span>;
  const Icon = pct < 0 ? ArrowDownRight : pct > 0 ? ArrowUpRight : Minus;
  const tone = pct < 0 ? "text-positive" : pct > 0 ? "text-negative" : "text-muted-foreground";
  return (
    <span className={cn("tnum inline-flex items-center gap-0.5 text-xs font-medium", tone, className)} aria-label={`${label ?? "Price change"} ${formatPct(pct, { sign: true })}`}>
      <Icon className="size-3.5" aria-hidden />
      {formatPct(pct, { sign: true })}
    </span>
  );
}
