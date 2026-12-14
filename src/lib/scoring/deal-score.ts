// Transparent deal scoring (0-100).
//
// A listing is scored only against comparable offers: the same reference in
// the same market segment (new from an authorized dealer, new grey market, or
// pre-owned). MSRP is deliberately not an input: a big discount from list
// price says nothing about whether the price is good relative to the market.
//
// Every component reports its points and a plain-English reason. When there
// is not enough comparable data, no score is given.

import type { ListingWithRetailer, PricePoint } from "@/lib/domain/types";
import { estimateTotalCost, median, round2, segmentOf, SEGMENT_LABEL, type MarketSegment } from "@/lib/pricing/stats";

export type DealClass = "exceptional" | "strong" | "fair" | "average" | "above_market";
export type DataConfidence = "high" | "medium" | "insufficient";

export interface ScoreComponent {
  key: string;
  label: string;
  points: number;
  max: number;
  detail: string;
  available: boolean;
}

export interface DealScore {
  score: number | null;
  classification: DealClass | null;
  confidence: DataConfidence;
  segment: MarketSegment;
  components: ScoreComponent[];
  summary: string;
  comparableCount: number;
  historyCount: number;
  currentMedian: number | null;
  historicalMedian: number | null;
}

export const DEAL_CLASS_LABEL: Record<DealClass, string> = {
  exceptional: "Exceptional",
  strong: "Strong",
  fair: "Fair",
  average: "Average",
  above_market: "Above market",
};

export const MIN_CURRENT_COMPARABLES = 3;
export const MIN_HISTORY_OBSERVATIONS = 5;
export const MIN_HISTORY_DAYS = 3;
const HISTORY_WINDOW_DAYS = 90;

const WEIGHTS = {
  vsCurrent: 35,
  vsHistory: 25,
  seller: 10,
  warranty: 10,
  freshness: 10,
  shipping: 5,
  condition: 5,
} as const;

export function classify(score: number): DealClass {
  if (score >= 85) return "exceptional";
  if (score >= 72) return "strong";
  if (score >= 58) return "fair";
  if (score >= 45) return "average";
  return "above_market";
}

/** 15% under the reference median earns full points, at the median half, 15% over zero. */
function relativePriceFraction(price: number, reference: number): number {
  const discount = 1 - price / reference;
  return Math.max(0, Math.min(1, 0.5 + discount / 0.3));
}

function fmtPct(n: number): string {
  return `${Math.abs(round2(n * 100)).toFixed(1)}%`;
}

export interface ScoreContext {
  /** Every current listing for the same watch (the scored listing may be included; it is skipped). */
  currentListings: ListingWithRetailer[];
  /** Price observations for the same watch. */
  history: PricePoint[];
  now?: Date;
}

export function scoreListing(listing: ListingWithRetailer, ctx: ScoreContext): DealScore {
  const now = ctx.now ?? new Date();
  const segment = segmentOf(listing.condition, listing.retailer.sellerType);
  const components: ScoreComponent[] = [];
  const cost = estimateTotalCost(listing, null);
  // Compare price + shipping so a cheap price with expensive shipping is not rewarded.
  const landed = listing.price + (cost.shipping ?? 0);

  // --- Current comparables --------------------------------------------------
  const comparables = ctx.currentListings.filter(
    (l) =>
      l.id !== listing.id &&
      l.watchId === listing.watchId &&
      l.availability !== "out_of_stock" &&
      segmentOf(l.condition, l.retailer.sellerType) === segment,
  );
  const comparableLanded = comparables.map((l) => l.price + (l.shippingCost ?? l.retailer.defaultShipping ?? 0));
  const currentMedian = median(comparableLanded);
  if (currentMedian !== null && comparables.length >= MIN_CURRENT_COMPARABLES) {
    const frac = relativePriceFraction(landed, currentMedian);
    const diff = 1 - landed / currentMedian;
    components.push({
      key: "vsCurrent",
      label: "vs. current comparable listings",
      points: round2(frac * WEIGHTS.vsCurrent),
      max: WEIGHTS.vsCurrent,
      available: true,
      detail: `${fmtPct(diff)} ${diff >= 0 ? "below" : "above"} the median of ${comparables.length} other ${SEGMENT_LABEL[segment].toLowerCase()} listings (${currentMedian.toFixed(0)} incl. shipping).`,
    });
  } else {
    components.push({
      key: "vsCurrent",
      label: "vs. current comparable listings",
      points: 0,
      max: WEIGHTS.vsCurrent,
      available: false,
      detail: `Only ${comparables.length} other ${SEGMENT_LABEL[segment].toLowerCase()} listing(s); at least ${MIN_CURRENT_COMPARABLES} are needed.`,
    });
  }

  // --- Historical comparables -----------------------------------------------
  const since = now.getTime() - HISTORY_WINDOW_DAYS * 86_400_000;
  const hist = ctx.history.filter(
    (p) =>
      p.watchId === listing.watchId &&
      p.listingId !== listing.id &&
      p.availability !== "out_of_stock" &&
      new Date(p.observedAt).getTime() >= since &&
      segmentOf(p.condition, p.sellerType) === segment,
  );
  const histDays = new Set(hist.map((p) => p.observedAt.slice(0, 10))).size;
  const historicalMedian = median(hist.map((p) => p.price));
  if (historicalMedian !== null && hist.length >= MIN_HISTORY_OBSERVATIONS && histDays >= MIN_HISTORY_DAYS) {
    const frac = relativePriceFraction(listing.price, historicalMedian);
    const diff = 1 - listing.price / historicalMedian;
    components.push({
      key: "vsHistory",
      label: `vs. ${HISTORY_WINDOW_DAYS}-day observed asking prices`,
      points: round2(frac * WEIGHTS.vsHistory),
      max: WEIGHTS.vsHistory,
      available: true,
      detail: `${fmtPct(diff)} ${diff >= 0 ? "below" : "above"} the median of ${hist.length} observed asking prices over ${histDays} days.`,
    });
  } else {
    components.push({
      key: "vsHistory",
      label: `vs. ${HISTORY_WINDOW_DAYS}-day observed asking prices`,
      points: 0,
      max: WEIGHTS.vsHistory,
      available: false,
      detail: `${hist.length} observation(s) on ${histDays} day(s); need ${MIN_HISTORY_OBSERVATIONS} across ${MIN_HISTORY_DAYS} days.`,
    });
  }

  // --- Seller reliability ----------------------------------------------------
  const rel = listing.retailer.reliabilityScore;
  components.push({
    key: "seller",
    label: "Seller reliability",
    points: round2(rel * WEIGHTS.seller),
    max: WEIGHTS.seller,
    available: true,
    detail: `${listing.retailer.name}: reliability ${(rel * 100).toFixed(0)}/100 (${listing.retailer.sellerType.replace(/_/g, " ")}).`,
  });

  // --- Warranty --------------------------------------------------------------
  const warrantyFrac = { manufacturer: 1, dealer: 0.6, unknown: 0.3, none: 0 }[listing.warranty];
  components.push({
    key: "warranty",
    label: "Warranty coverage",
    points: round2(warrantyFrac * WEIGHTS.warranty),
    max: WEIGHTS.warranty,
    available: true,
    detail:
      listing.warranty === "manufacturer"
        ? "Manufacturer warranty."
        : listing.warranty === "dealer"
          ? `Dealer warranty${listing.warrantyMonths ? ` (${listing.warrantyMonths} months)` : ""}; not the manufacturer's.`
          : listing.warranty === "none"
            ? "No warranty."
            : "Warranty not stated.",
  });

  // --- Freshness -------------------------------------------------------------
  const ageH = (now.getTime() - new Date(listing.lastCheckedAt).getTime()) / 3_600_000;
  const freshFrac = listing.freshness === "stale" || listing.freshness === "unavailable" ? 0 : ageH <= 12 ? 1 : ageH <= 24 ? 0.7 : ageH <= 72 ? 0.4 : 0;
  components.push({
    key: "freshness",
    label: "Listing freshness",
    points: round2(freshFrac * WEIGHTS.freshness),
    max: WEIGHTS.freshness,
    available: true,
    detail: `Last checked ${ageH < 1 ? "under an hour" : `${Math.round(ageH)} hours`} ago${listing.freshness === "stale" ? " (stale)" : ""}.`,
  });

  // --- Shipping --------------------------------------------------------------
  const ship = cost.shipping;
  const shipFrac = ship === null ? 0.4 : ship === 0 ? 1 : Math.max(0, 1 - ship / (listing.price * 0.05));
  components.push({
    key: "shipping",
    label: "Shipping cost",
    points: round2(shipFrac * WEIGHTS.shipping),
    max: WEIGHTS.shipping,
    available: true,
    detail: ship === null ? "Shipping cost unknown." : ship === 0 ? "Free shipping." : `Shipping ${ship.toFixed(2)}.`,
  });

  // --- Condition (within segment) -------------------------------------------
  const condFrac = { new: 1, unworn: 1, pre_owned_excellent: 0.8, pre_owned_good: 0.6, pre_owned_fair: 0.2, unknown: 0.2 }[listing.condition];
  components.push({
    key: "condition",
    label: "Condition",
    points: round2(condFrac * WEIGHTS.condition),
    max: WEIGHTS.condition,
    available: true,
    detail: `Listed as ${listing.condition.replace(/_/g, " ")}.`,
  });

  // --- Confidence & total ----------------------------------------------------
  const hasCurrent = components[0].available;
  const hasHistory = components[1].available;
  const confidence: DataConfidence = hasCurrent && hasHistory ? "high" : hasCurrent || hasHistory ? "medium" : "insufficient";

  const base = { segment, components, comparableCount: comparables.length, historyCount: hist.length, currentMedian, historicalMedian };

  if (confidence === "insufficient") {
    return {
      ...base,
      score: null,
      classification: null,
      confidence,
      summary: "Not enough comparable pricing data to score this listing. Price and seller details are shown without a rating.",
    };
  }

  // Rescale over available components so missing price data neither inflates nor deflates the score.
  const avail = components.filter((c) => c.available);
  const score = Math.round((avail.reduce((s, c) => s + c.points, 0) / avail.reduce((s, c) => s + c.max, 0)) * 100);
  const classification = classify(score);
  const top = [...avail].sort((a, b) => b.points / b.max - a.points / a.max)[0];
  const weakest = [...avail].sort((a, b) => a.points / a.max - b.points / b.max)[0];
  return {
    ...base,
    score,
    classification,
    confidence,
    summary: `${DEAL_CLASS_LABEL[classification]} (${score}/100, ${confidence} confidence). Strongest factor: ${top.label.toLowerCase()}. Weakest: ${weakest.label.toLowerCase()}.`,
  };
}
