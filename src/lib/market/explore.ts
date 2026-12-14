// Explore: URL search params <-> filters, and filtering/sorting of watches.
// Pure so it can be unit-tested and shared by server pages.

import { z } from "zod";
import { AVAILABILITY, CONDITIONS, MOVEMENT_TYPES, SELLER_TYPES, WARRANTY_TYPES, type ListingWithRetailer, type MarketSummary, type Watch } from "@/lib/domain/types";
import { median } from "@/lib/pricing/stats";
import { normalizeReference, normalizeText } from "@/lib/matching/normalize";

const list = <T extends readonly [string, ...string[]]>(values: T) =>
  z.preprocess((v) => (v === undefined ? [] : Array.isArray(v) ? v : String(v).split(",")), z.array(z.enum(values)).catch([]));
const strList = z.preprocess((v) => (v === undefined ? [] : Array.isArray(v) ? v : String(v).split(",")), z.array(z.string().max(60)).max(30).catch([]));
const optNum = z.coerce.number().nonnegative().max(1_000_000).optional().catch(undefined);

export const SORTS = ["relevance", "price_asc", "price_desc", "discount", "change_30d", "listings", "name"] as const;
export const SORT_LABEL: Record<(typeof SORTS)[number], string> = {
  relevance: "Relevance",
  price_asc: "Lowest price",
  price_desc: "Highest price",
  discount: "Largest discount vs. median",
  change_30d: "Biggest 30-day drop",
  listings: "Most listings",
  name: "Brand & model",
};

export const filterSchema = z.object({
  q: z.string().trim().max(80).optional().catch(undefined),
  brand: strList,
  model: z.string().trim().max(80).optional().catch(undefined),
  ref: z.string().trim().max(40).optional().catch(undefined),
  min: optNum,
  max: optNum,
  dmin: optNum,
  dmax: optNum,
  dial: strList,
  movement: list(MOVEMENT_TYPES),
  case: strList,
  bracelet: strList,
  wr: optNum,
  condition: list(CONDITIONS),
  retailer: strList,
  warranty: list(WARRANTY_TYPES),
  seller: list(SELLER_TYPES),
  ad: z.enum(["1"]).optional().catch(undefined),
  disc: optNum,
  avail: list(AVAILABILITY),
  sort: z.enum(SORTS).default("relevance").catch("relevance"),
  view: z.enum(["grid", "table"]).default("grid").catch("grid"),
  page: z.coerce.number().int().min(1).max(1000).default(1).catch(1),
});

export type ExploreFilters = z.infer<typeof filterSchema>;

export function parseFilters(params: Record<string, string | string[] | undefined>): ExploreFilters {
  return filterSchema.parse(params);
}

/** Serialize filters to a query string, omitting defaults. */
export function filtersToQuery(f: Partial<ExploreFilters>): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(f)) {
    if (v === undefined || v === null || v === "") continue;
    if (Array.isArray(v)) {
      if (v.length) p.set(k, v.join(","));
    } else if ((k === "sort" && v === "relevance") || (k === "view" && v === "grid") || (k === "page" && v === 1)) {
      continue;
    } else p.set(k, String(v));
  }
  return p.toString();
}

export interface ExploreRow {
  watch: Watch;
  summary: MarketSummary;
  /** Lowest active price among listings that pass the listing-level filters. */
  bestPrice: number | null;
  bestListing: ListingWithRetailer | null;
  matchingListings: number;
  /** % the best price sits below the median of all active listings (positive = below). */
  discountVsMedian: number | null;
}

const hasListingFilters = (f: ExploreFilters) =>
  f.condition.length > 0 || f.retailer.length > 0 || f.warranty.length > 0 || f.seller.length > 0 || f.ad === "1" || f.avail.length > 0;

export function listingPasses(l: ListingWithRetailer, f: ExploreFilters): boolean {
  if (f.avail.length ? !f.avail.includes(l.availability) : l.availability === "out_of_stock") return false;
  if (f.condition.length && !f.condition.includes(l.condition)) return false;
  if (f.retailer.length && !f.retailer.includes(l.retailer.slug)) return false;
  if (f.warranty.length && !f.warranty.includes(l.warranty)) return false;
  if (f.seller.length && !f.seller.includes(l.retailer.sellerType)) return false;
  if (f.ad === "1" && !(l.retailer.sellerType === "authorized_dealer" || l.retailer.sellerType === "brand_boutique")) return false;
  return true;
}

export function textScore(w: Watch, q: string): number {
  const nq = normalizeText(q);
  if (!nq) return 1;
  const refQ = normalizeReference(q);
  if (refQ.length >= 4 && (w.referenceNormalized.includes(refQ) || normalizeReference(w.reference).includes(refQ))) return 3;
  const hay = normalizeText(`${w.brandName} ${w.collection} ${w.model} ${w.variant ?? ""} ${w.dialColor ?? ""}`);
  const tokens = nq.split(" ");
  const hits = tokens.filter((t) => hay.includes(t)).length;
  return hits === tokens.length ? 2 : 0;
}

export function exploreWatches(
  watches: Watch[],
  listingsByWatch: Map<string, ListingWithRetailer[]>,
  summaries: Map<string, MarketSummary>,
  f: ExploreFilters,
): ExploreRow[] {
  const rows: Array<ExploreRow & { relevance: number }> = [];
  for (const w of watches) {
    const relevance = f.q ? textScore(w, f.q) : 1;
    if (relevance === 0) continue;
    if (f.brand.length && !f.brand.includes(w.brandSlug)) continue;
    if (f.model && !normalizeText(`${w.collection} ${w.model}`).includes(normalizeText(f.model))) continue;
    if (f.ref && !w.referenceNormalized.includes(normalizeReference(f.ref))) continue;
    if (f.dial.length && !(w.dialColor && f.dial.includes(w.dialColor))) continue;
    if (f.movement.length && !(w.movementType && f.movement.includes(w.movementType))) continue;
    if (f.case.length && !(w.caseMaterial && f.case.includes(w.caseMaterial))) continue;
    if (f.bracelet.length && !(w.braceletMaterial && f.bracelet.includes(w.braceletMaterial))) continue;
    if (f.dmin !== undefined && !(w.caseDiameterMm !== null && w.caseDiameterMm >= f.dmin)) continue;
    if (f.dmax !== undefined && !(w.caseDiameterMm !== null && w.caseDiameterMm <= f.dmax)) continue;
    if (f.wr !== undefined && !((w.specs?.waterResistanceM ?? -1) >= f.wr)) continue;

    const all = listingsByWatch.get(w.id) ?? [];
    const passing = all.filter((l) => listingPasses(l, f));
    if (hasListingFilters(f) && passing.length === 0) continue;
    const best = passing.reduce<ListingWithRetailer | null>((b, l) => (!b || l.price < b.price ? l : b), null);
    const bestPrice = best?.price ?? null;
    if (f.min !== undefined && !(bestPrice !== null && bestPrice >= f.min)) continue;
    if (f.max !== undefined && !(bestPrice !== null && bestPrice <= f.max)) continue;
    const med = median(all.filter((l) => l.availability !== "out_of_stock").map((l) => l.price));
    const discountVsMedian = bestPrice !== null && med ? Math.round(((med - bestPrice) / med) * 1000) / 10 : null;
    if (f.disc !== undefined && !(discountVsMedian !== null && discountVsMedian >= f.disc)) continue;
    rows.push({ watch: w, summary: summaries.get(w.id)!, bestPrice, bestListing: best, matchingListings: passing.length, discountVsMedian, relevance });
  }

  const nullLast = (a: number | null, b: number | null, dir: 1 | -1) => (a === null ? 1 : b === null ? -1 : (a - b) * dir);
  const name = (r: ExploreRow) => `${r.watch.brandName} ${r.watch.model} ${r.watch.reference}`;
  rows.sort((a, b) => {
    switch (f.sort) {
      case "price_asc": return nullLast(a.bestPrice, b.bestPrice, 1);
      case "price_desc": return nullLast(a.bestPrice, b.bestPrice, -1);
      case "discount": return nullLast(a.discountVsMedian, b.discountVsMedian, -1);
      case "change_30d": return nullLast(a.summary.change30dPct, b.summary.change30dPct, 1);
      case "listings": return b.matchingListings - a.matchingListings;
      case "name": return name(a).localeCompare(name(b));
      default: return b.relevance - a.relevance || name(a).localeCompare(name(b));
    }
  });
  return rows;
}

export const PAGE_SIZE = 12;

export function paginate<T>(rows: T[], page: number, size = PAGE_SIZE) {
  const pages = Math.max(1, Math.ceil(rows.length / size));
  const current = Math.min(page, pages);
  return { items: rows.slice((current - 1) * size, current * size), page: current, pages, total: rows.length };
}

/** Distinct facet values present in the catalog, for filter controls. */
export function facets(watches: Watch[], listings: ListingWithRetailer[]) {
  const uniq = (xs: Array<string | null>) => [...new Set(xs.filter((x): x is string => Boolean(x)))].sort();
  return {
    dials: uniq(watches.map((w) => w.dialColor)),
    cases: uniq(watches.map((w) => w.caseMaterial)),
    bracelets: uniq(watches.map((w) => w.braceletMaterial)),
    movements: uniq(watches.map((w) => w.movementType)),
    retailers: [...new Map(listings.map((l) => [l.retailer.slug, l.retailer.name])).entries()].map(([slug, name]) => ({ slug, name })).sort((a, b) => a.name.localeCompare(b.name)),
  };
}
