import type { DealClass, DataConfidence } from "@/lib/scoring/deal-score";
import { DEAL_CLASS_LABEL } from "@/lib/scoring/deal-score";
import { cn } from "@/lib/utils";

const TONE: Record<DealClass, string> = {
  exceptional: "text-positive border-positive/40",
  strong: "text-positive/90 border-positive/25",
  fair: "text-gold border-gold/30",
  average: "text-muted-foreground border-border",
  above_market: "text-negative border-negative/30",
};

export function DealPill({ score, classification, confidence, className }: { score: number | null; classification: DealClass | null; confidence: DataConfidence; className?: string }) {
  if (score === null || classification === null) {
    return <span className={cn("inline-flex items-center rounded-sm border border-dashed px-1.5 py-0.5 text-[0.7rem] text-muted-foreground", className)}>Not scored</span>;
  }
  return (
    <span className={cn("tnum inline-flex items-center gap-1.5 rounded-sm border px-1.5 py-0.5 text-[0.7rem] font-medium whitespace-nowrap", TONE[classification], className)} title={`${confidence} confidence`}>
      <span className="font-semibold">{score}</span>
      <span className="opacity-90">{DEAL_CLASS_LABEL[classification]}</span>
      {confidence === "medium" && <span className="opacity-60" aria-label="medium confidence">·M</span>}
    </span>
  );
}
