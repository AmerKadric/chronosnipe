// Market analytics computed from listings and observed asking prices.
// Everything here describes ASKING prices seen at retailers, not completed
// sales. Labels in the UI say so.

import type { ListingWithRetailer, MarketSummary, PricePoint, Watch } from "@/lib/domain/types";
import { scoreListing, type DealScore } from "@/lib/scoring/deal-score";
import { dailySeries, median, observedLow, pctChange, percentile, round2, segmentOf, windowChangePct } from "@/lib/pricing/stats";

export function groupBy<T, K>(items: T[], key: (t: T) => K): Map<K, T[]> {
  const m = new Map<K, T[]>();
  for (const i of items) {
    const k = key(i);
    const arr = m.get(k);
    if (arr) arr.push(i);
    else m.set(k, [i]);
  }
  return m;
}

export interface MarketIndex {
  listingsByWatch: Map<string, ListingWithRetailer[]>;
  historyByWatch: Map<string, PricePoint[]>;
}

export function indexMarket(listings: ListingWithRetailer[], history: PricePoint[]): MarketIndex {
  return {
    listingsByWatch: groupBy(listings, (l) => l.watchId ?? ""),
    historyByWatch: groupBy(history, (p) => p.watchId),
  };
}

export function summarize(watch: Watch, idx: MarketIndex, now: Date = new Date()): MarketSummary {
  const listings = idx.listingsByWatch.get(watch.id) ?? [];
  const history = idx.historyByWatch.get(watch.id) ?? [];
  const active = listings.filter((l) => l.availability !== "out_of_stock");
  const prices = active.map((l) => l.price);
  const low = observedLow(history);
  return {
    watchId: watch.id,
    activeListings: active.length,
    lowestPrice: prices.length ? Math.min(...prices) : null,
    medianPrice: median(prices),
    observedLow: low?.price ?? null,
    observedLowAt: low?.at ?? null,
    lastCheckedAt: listings.reduce<string | null>((m, l) => (!m || l.lastCheckedAt > m ? l.lastCheckedAt : m), null),
    change30dPct: windowChangePct(history, 30, now),
  };
}

export interface ScoredListing {
  listing: ListingWithRetailer;
  watch: Watch;
  deal: DealScore;
}

export function scoreAll(watches: Watch[], idx: MarketIndex, now: Date = new Date()): ScoredListing[] {
  const out: ScoredListing[] = [];
  for (const watch of watches) {
    const listings = idx.listingsByWatch.get(watch.id) ?? [];
    const history = idx.historyByWatch.get(watch.id) ?? [];
    for (const listing of listings) {
      if (listing.availability === "out_of_stock") continue;
      out.push({ listing, watch, deal: scoreListing(listing, { currentListings: listings, history, now }) });
    }
  }
  return out;
}

export interface PriceChange {
  watch: Watch;
  listing: ListingWithRetailer;
  from: number;
  to: number;
  pct: number;
  at: string;
}

/** Most recent price change per listing, newest first. */
export function recentPriceChanges(watches: Watch[], idx: MarketIndex, limit = 10): PriceChange[] {
  const watchById = new Map(watches.map((w) => [w.id, w]));
  const changes: PriceChange[] = [];
  for (const [watchId, points] of idx.historyByWatch) {
    const watch = watchById.get(watchId);
    if (!watch) continue;
    const listings = new Map((idx.listingsByWatch.get(watchId) ?? []).map((l) => [l.id, l]));
    for (const [listingId, pts] of groupBy(points, (p) => p.listingId)) {
      const listing = listings.get(listingId);
      if (!listing) continue;
      const sorted = pts.filter((p) => p.availability !== "out_of_stock").sort((a, b) => a.observedAt.localeCompare(b.observedAt));
      for (let i = sorted.length - 1; i > 0; i--) {
        if (sorted[i].price !== sorted[i - 1].price) {
          changes.push({ watch, listing, from: sorted[i - 1].price, to: sorted[i].price, pct: pctChange(sorted[i - 1].price, sorted[i].price), at: sorted[i].observedAt });
          break;
        }
      }
    }
  }
  return changes.sort((a, b) => b.at.localeCompare(a.at)).slice(0, limit);
}

/** Monthly median of daily lowest asks, per brand, as an index (first month = 100). */
export function brandTrends(watches: Watch[], idx: MarketIndex, months = 12, now: Date = new Date()) {
  const byBrand = groupBy(watches, (w) => w.brandName);
  const monthKeys: string[] = [];
  for (let i = months - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    monthKeys.push(d.toISOString().slice(0, 7));
  }
  const series: Record<string, Record<string, number | null>> = {};
  for (const [brand, ws] of byBrand) {
    // Per watch, monthly median of daily lows, indexed to the watch's first month,
    // then averaged across the brand's watches so expensive references don't dominate.
    const perMonth = new Map<string, number[]>();
    for (const w of ws) {
      const daily = dailySeries(idx.historyByWatch.get(w.id) ?? [], "all", now);
      const monthly = new Map<string, number>();
      for (const [m, days] of groupBy(daily, (d) => d.day.slice(0, 7))) monthly.set(m, median(days.map((d) => d.low))!);
      const base = monthKeys.map((m) => monthly.get(m)).find((v) => v !== undefined);
      if (!base) continue;
      for (const m of monthKeys) {
        const v = monthly.get(m);
        if (v !== undefined) {
          const arr = perMonth.get(m) ?? [];
          arr.push((v / base) * 100);
          perMonth.set(m, arr);
        }
      }
    }
    if (perMonth.size < 2) continue;
    series[brand] = Object.fromEntries(monthKeys.map((m) => [m, perMonth.has(m) ? round2(median(perMonth.get(m)!)!) : null]));
  }
  return { months: monthKeys, series };
}

export function priceDistributionByBrand(watches: Watch[], idx: MarketIndex) {
  const out: Array<{ brand: string; min: number; p25: number; median: number; p75: number; max: number; count: number }> = [];
  for (const [brand, ws] of groupBy(watches, (w) => w.brandName)) {
    const prices = ws.flatMap((w) => (idx.listingsByWatch.get(w.id) ?? []).filter((l) => l.availability !== "out_of_stock").map((l) => l.price));
    if (prices.length === 0) continue;
    out.push({ brand, min: Math.min(...prices), p25: percentile(prices, 0.25)!, median: median(prices)!, p75: percentile(prices, 0.75)!, max: Math.max(...prices), count: prices.length });
  }
  return out.sort((a, b) => a.median - b.median);
}

/** Average % a retailer's asks sit above/below the median ask for the same watch and segment. */
export function retailerPricePosition(watches: Watch[], idx: MarketIndex) {
  const deltas = new Map<string, { name: string; values: number[] }>();
  for (const w of watches) {
    const listings = (idx.listingsByWatch.get(w.id) ?? []).filter((l) => l.availability !== "out_of_stock");
    for (const [, seg] of groupBy(listings, (l) => segmentOf(l.condition, l.retailer.sellerType))) {
      if (seg.length < 2) continue;
      const med = median(seg.map((l) => l.price))!;
      for (const l of seg) {
        const entry = deltas.get(l.retailerId) ?? { name: l.retailer.name, values: [] };
        entry.values.push(((l.price - med) / med) * 100);
        deltas.set(l.retailerId, entry);
      }
    }
  }
  return [...deltas.entries()]
    .map(([id, d]) => ({ retailerId: id, retailer: d.name, avgVsMedianPct: round2(d.values.reduce((a, b) => a + b, 0) / d.values.length), samples: d.values.length }))
    .sort((a, b) => a.avgVsMedianPct - b.avgVsMedianPct);
}

export const PRICE_BANDS = [
  { key: "under-500", label: "Under $500", min: 0, max: 500 },
  { key: "500-1000", label: "$500–1,000", min: 500, max: 1000 },
  { key: "1000-2500", label: "$1,000–2,500", min: 1000, max: 2500 },
  { key: "2500-plus", label: "$2,500+", min: 2500, max: Infinity },
] as const;

export function movementByPriceBand(watches: Watch[], idx: MarketIndex, summaries: Map<string, MarketSummary>) {
  return PRICE_BANDS.map((band) => {
    const changes = watches
      .filter((w) => {
        const m = summaries.get(w.id)?.medianPrice;
        return m !== null && m !== undefined && m >= band.min && m < band.max;
      })
      .map((w) => summaries.get(w.id)!.change30dPct)
      .filter((c): c is number => c !== null);
    return { band: band.label, watches: changes.length, medianChange30dPct: changes.length ? round2(median(changes)!) : null };
  });
}
