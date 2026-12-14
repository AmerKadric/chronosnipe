// Price statistics. Pure functions, no I/O.

import type { Availability, ListingCondition, ListingWithRetailer, PricePoint, Retailer, SellerType } from "@/lib/domain/types";

export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

/** Linear-interpolated percentile, p in [0, 1]. */
export function percentile(values: number[], p: number): number | null {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  const idx = (s.length - 1) * Math.min(1, Math.max(0, p));
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  return s[lo] + (s[hi] - s[lo]) * (idx - lo);
}

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function pctChange(from: number, to: number): number {
  if (from === 0) return 0;
  return round2(((to - from) / from) * 100);
}

export const isActive = (a: Availability) => a !== "out_of_stock";

/**
 * Comparable market segments. Deal scoring and medians compare like with
 * like: a new watch from an authorized dealer is not compared to a used one
 * from a private seller.
 */
export type MarketSegment = "new_authorized" | "new_grey" | "pre_owned";

export function segmentOf(condition: ListingCondition, sellerType: SellerType): MarketSegment {
  if (condition === "new" || condition === "unworn") {
    return sellerType === "authorized_dealer" || sellerType === "brand_boutique" ? "new_authorized" : "new_grey";
  }
  return "pre_owned";
}

export const SEGMENT_LABEL: Record<MarketSegment, string> = {
  new_authorized: "New · authorized",
  new_grey: "New · grey market",
  pre_owned: "Pre-owned",
};

// ---------------------------------------------------------------------------
// Cost
// ---------------------------------------------------------------------------

export interface CostBreakdown {
  price: number;
  shipping: number | null;
  tax: number | null;
  total: number;
  /** True when shipping or tax are unknown, so `total` is a lower bound. */
  isPartial: boolean;
}

/**
 * Estimated landed cost. Tax is only estimated when the retailer is known to
 * collect sales tax and the user has supplied a rate; otherwise it is null
 * (unknown), never zero.
 */
export function estimateTotalCost(
  listing: Pick<ListingWithRetailer, "price" | "shippingCost"> & { retailer: Pick<Retailer, "collectsSalesTax" | "defaultShipping"> },
  taxRatePct: number | null,
): CostBreakdown {
  const shipping = listing.shippingCost ?? listing.retailer.defaultShipping ?? null;
  let tax: number | null = null;
  if (listing.retailer.collectsSalesTax === false) tax = 0;
  else if (listing.retailer.collectsSalesTax === true && taxRatePct !== null) tax = round2((listing.price * taxRatePct) / 100);
  const total = round2(listing.price + (shipping ?? 0) + (tax ?? 0));
  return { price: listing.price, shipping, tax, total, isPartial: shipping === null || tax === null };
}

// ---------------------------------------------------------------------------
// History
// ---------------------------------------------------------------------------

export const HISTORY_RANGES = ["7d", "30d", "90d", "6m", "1y", "all"] as const;
export type HistoryRange = (typeof HISTORY_RANGES)[number];

const RANGE_DAYS: Record<HistoryRange, number | null> = { "7d": 7, "30d": 30, "90d": 90, "6m": 182, "1y": 365, all: null };

export function rangeStart(range: HistoryRange, now: Date = new Date()): Date | null {
  const days = RANGE_DAYS[range];
  return days === null ? null : new Date(now.getTime() - days * 86_400_000);
}

export interface DailyLow {
  day: string; // YYYY-MM-DD
  low: number;
  median: number;
  observations: number;
}

/**
 * One point per day: the lowest and median asking price among listings that
 * were active that day.
 *
 * History rows are written when a listing is first seen and whenever its price
 * or availability changes, so each listing's state is its most recent
 * observation at or before the end of the day (the asking price in effect,
 * not an interpolation). Days before the first observation are not plotted.
 */
export function dailySeries(points: PricePoint[], range: HistoryRange, now: Date = new Date()): DailyLow[] {
  if (points.length === 0) return [];
  const byListing = new Map<string, PricePoint[]>();
  for (const p of points) {
    const arr = byListing.get(p.listingId);
    if (arr) arr.push(p);
    else byListing.set(p.listingId, [p]);
  }
  for (const arr of byListing.values()) arr.sort((a, b) => a.observedAt.localeCompare(b.observedAt));

  const first = points.reduce((m, p) => (p.observedAt < m ? p.observedAt : m), points[0].observedAt);
  const startDay = Date.UTC(+first.slice(0, 4), +first.slice(5, 7) - 1, +first.slice(8, 10));
  const endDay = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const rangeFrom = rangeStart(range, now);
  const cursors = new Map<string, number>([...byListing.keys()].map((k) => [k, -1]));
  const out: DailyLow[] = [];

  for (let day = startDay; day <= endDay; day += 86_400_000) {
    const dayEnd = new Date(day + 86_400_000).toISOString();
    const active: number[] = [];
    for (const [id, obs] of byListing) {
      let i = cursors.get(id)!;
      while (i + 1 < obs.length && obs[i + 1].observedAt < dayEnd) i++;
      cursors.set(id, i);
      if (i >= 0 && isActive(obs[i].availability)) active.push(obs[i].price);
    }
    if (rangeFrom && day + 86_400_000 <= rangeFrom.getTime()) continue;
    if (active.length === 0) continue;
    out.push({ day: new Date(day).toISOString().slice(0, 10), low: Math.min(...active), median: round2(median(active)!), observations: active.length });
  }
  return out;
}

/** Lowest price ever observed in the given history, with its timestamp. */
export function observedLow(points: PricePoint[]): { price: number; at: string } | null {
  let best: PricePoint | null = null;
  for (const p of points) if (isActive(p.availability) && (!best || p.price < best.price)) best = p;
  return best ? { price: best.price, at: best.observedAt } : null;
}

/**
 * Change in the daily lowest ask over the trailing window (first day in the
 * window vs. today). Null if fewer than two days of data in the window.
 */
export function windowChangePct(points: PricePoint[], days: number, now: Date = new Date()): number | null {
  const start = new Date(now.getTime() - days * 86_400_000).toISOString().slice(0, 10);
  const series = dailySeries(points, "all", now).filter((d) => d.day >= start);
  if (series.length < 2) return null;
  return pctChange(series[0].low, series[series.length - 1].low);
}
