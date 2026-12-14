// DEMONSTRATION DATA.
//
// Used only when ChronoSniper runs without a database (or with
// FORCE_DEMO_MODE=true). Every retailer here is fictional and named with a
// "(demo)" suffix, every listing has freshness "demo", and every price and
// price-history point is synthetic, generated from a fixed seed. The UI shows a
// demo banner and labels on every surface that displays these values.
//
// Real retailers (eBay, Jomashop, ...) are included without any listings so
// their integration status can be shown.

import type { ListingWithRetailer, PricePoint, ProviderInfo, Retailer, SyncLog, MatchReview, Watch, Brand } from "@/lib/domain/types";
import { normalizeReference } from "@/lib/matching/normalize";
import { BRANDS, WATCHES } from "./catalog";
import { PROVIDER_SEED, RETAILER_SEED } from "./sources";

// Deterministic PRNG (mulberry32).
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

const id = (prefix: string, key: string) => `${prefix}-${hash(`${prefix}:${key}`).toString(16).padStart(8, "0")}`;

export const DEMO_BRANDS: Brand[] = BRANDS.map((b) => ({ ...b, id: id("brand", b.slug) }));
const brandBySlug = new Map(DEMO_BRANDS.map((b) => [b.slug, b]));

export const DEMO_WATCHES: Watch[] = WATCHES.map((w) => {
  const brand = brandBySlug.get(w.brandSlug)!;
  return {
    id: id("watch", w.slug),
    slug: w.slug,
    brandId: brand.id,
    brandName: brand.name,
    brandSlug: brand.slug,
    collection: w.collection,
    model: w.model,
    reference: w.reference,
    referenceNormalized: normalizeReference(w.reference, w.brandSlug),
    variant: w.variant,
    dialColor: w.dialColor,
    caseMaterial: w.caseMaterial,
    braceletMaterial: w.braceletMaterial,
    movementType: w.movementType,
    caseDiameterMm: w.caseDiameterMm,
    officialMsrp: w.officialMsrp,
    msrpCurrency: "USD",
    msrpVerifiedAt: w.msrpVerifiedAt,
    verificationStatus: w.verificationStatus,
    verificationSource: w.verificationSource,
    imageUrl: null,
    imageCredit: null,
    specs: {
      caliber: null,
      movementNotes: null,
      powerReserveHours: null,
      accuracySpec: null,
      frequencyVph: null,
      jewels: null,
      caseThicknessMm: null,
      lugToLugMm: null,
      lugWidthMm: null,
      crystal: null,
      waterResistanceM: null,
      braceletDetails: null,
      clasp: null,
      complications: [],
      manufacturerWarrantyYears: null,
      sourceUrl: w.verificationSource,
      ...w.specs,
    },
  };
});

const retailer = (r: Omit<Retailer, "id" | "authorizedBrandIds" | "shipsTo" | "isActive"> & { authorizedBrandSlugs?: string[] }): Retailer => ({
  ...r,
  id: id("retailer", r.slug),
  authorizedBrandIds: (r.authorizedBrandSlugs ?? []).map((s) => brandBySlug.get(s)!.id),
  shipsTo: ["US"],
  isActive: true,
});

export const DEMO_RETAILERS: Retailer[] = [
  retailer({ slug: "demo-meridian", name: "Meridian & Co. (demo)", websiteUrl: null, sellerType: "authorized_dealer", reliabilityScore: 0.92, authorizedBrandSlugs: ["tissot", "hamilton", "longines", "seiko", "citizen"], defaultShipping: 0, collectsSalesTax: true, returnPolicyDays: 30, affiliateProgram: null, providerKey: "demo" }),
  retailer({ slug: "demo-atelier", name: "Atelier Hours Boutique (demo)", websiteUrl: null, sellerType: "brand_boutique", reliabilityScore: 0.95, authorizedBrandSlugs: ["seiko", "orient", "casio"], defaultShipping: 0, collectsSalesTax: true, returnPolicyDays: 14, affiliateProgram: null, providerKey: "demo" }),
  retailer({ slug: "demo-northgate", name: "Northgate Watch Exchange (demo)", websiteUrl: null, sellerType: "grey_market", reliabilityScore: 0.8, defaultShipping: 0, collectsSalesTax: null, returnPolicyDays: 30, affiliateProgram: "demo-affiliate", providerKey: "demo" }),
  retailer({ slug: "demo-halden", name: "Halden Pre-Owned (demo)", websiteUrl: null, sellerType: "pre_owned_dealer", reliabilityScore: 0.86, defaultShipping: 25, collectsSalesTax: false, returnPolicyDays: 14, affiliateProgram: null, providerKey: "demo" }),
  retailer({ slug: "demo-market", name: "Open Market Sellers (demo)", websiteUrl: null, sellerType: "marketplace", reliabilityScore: 0.6, defaultShipping: 15, collectsSalesTax: true, returnPolicyDays: null, affiliateProgram: null, providerKey: "demo" }),
];

/** Real retailers, shown with their integration status. No listings or prices are attributed to them. */
export const REAL_RETAILERS: Retailer[] = RETAILER_SEED.map((r) =>
  retailer({ ...r, defaultShipping: null, collectsSalesTax: null, returnPolicyDays: null }),
);

// Synthetic price levels per watch: used only to generate demonstration data.
const DEMO_LEVEL: Record<string, number> = {
  "T137.407.11.041.00": 720,
  "T137.410.11.041.00": 390,
  "T127.407.11.041.00": 740,
  "T127.410.11.041.00": 410,
  "T151.422.11.031.00": 560,
  SSC813: 610,
  SRPB41: 380,
  SRPD51: 260,
  "NJ0150-81L": 360,
  "NJ0180-80M": 640,
  "BN0150-28E": 210,
  H69439931: 560,
  "RA-AC0M01S": 190,
  "RA-AA0003R": 280,
  "OCW-T200S-1A": 820,
  "L3.830.4.97.6": 2350,
  "L3.781.4.96.6": 1900,
};

interface DemoState {
  listings: ListingWithRetailer[];
  history: PricePoint[];
}

let cached: { hour: number; state: DemoState } | null = null;

/** Demo listings and history, regenerated once per hour so "last checked" stays plausible. */
export function demoState(now: Date = new Date()): DemoState {
  const hour = Math.floor(now.getTime() / 3_600_000);
  if (cached && cached.hour === hour) return cached.state;
  const anchor = hour * 3_600_000;
  const listings: ListingWithRetailer[] = [];
  const history: PricePoint[] = [];

  for (const w of DEMO_WATCHES) {
    const level = DEMO_LEVEL[w.reference] ?? 500;
    const rand = rng(hash(w.reference));
    // Pick 3-6 demo retailers per watch.
    const pool = [...DEMO_RETAILERS].sort(() => rand() - 0.5);
    const count = 3 + Math.floor(rand() * 3);
    for (let i = 0; i < count; i++) {
      const r = pool[i % pool.length];
      const preOwned = r.sellerType === "pre_owned_dealer" || (r.sellerType === "marketplace" && rand() < 0.6);
      const condition = preOwned ? (rand() < 0.5 ? "pre_owned_excellent" : "pre_owned_good") : rand() < 0.15 ? "unworn" : "new";
      const segFactor = preOwned ? 0.78 : r.sellerType === "grey_market" ? 0.86 : r.sellerType === "marketplace" ? 0.9 : 1;
      const listingId = id("listing", `${w.slug}:${r.slug}:${i}`);
      // Random walk over ~13 months with a price change roughly weekly.
      let price = level * segFactor * (0.95 + rand() * 0.12);
      const days = 120 + Math.floor(rand() * 280);
      const firstSeen = anchor - days * 86_400_000;
      let lastChange = firstSeen;
      let availability: ListingWithRetailer["availability"] = "in_stock";
      for (let d = days; d >= 0; d -= 1 + Math.floor(rand() * 9)) {
        const t = anchor - d * 86_400_000 - Math.floor(rand() * 20) * 3_600_000;
        const drift = (rand() - 0.52) * 0.035;
        price = Math.max(level * 0.55, price * (1 + drift));
        if (rand() < 0.04) availability = availability === "out_of_stock" ? "in_stock" : "out_of_stock";
        if (d === 0 && availability === "out_of_stock" && rand() < 0.5) availability = "in_stock";
        history.push({
          listingId,
          watchId: w.id,
          price: Math.round(price),
          currency: "USD",
          availability,
          condition,
          sellerType: r.sellerType,
          observedAt: new Date(Math.min(t, anchor)).toISOString(),
          source: "demo",
        });
        lastChange = Math.min(t, anchor);
      }
      const shipping = r.defaultShipping;
      listings.push({
        id: listingId,
        watchId: w.id,
        retailerId: r.id,
        providerKey: "demo",
        externalId: `${r.slug}-${w.referenceNormalized}-${i}`,
        title: `${w.brandName} ${w.model} ${w.reference}${preOwned ? " (pre-owned)" : ""}`,
        url: "https://example.com/demo-listing",
        affiliateUrl: r.affiliateProgram ? "https://example.com/demo-listing?aff=demo" : null,
        price: Math.round(price),
        currency: "USD",
        shippingCost: shipping,
        condition,
        warranty: r.sellerType === "authorized_dealer" || r.sellerType === "brand_boutique" ? "manufacturer" : r.sellerType === "marketplace" ? "unknown" : "dealer",
        warrantyMonths: r.sellerType === "grey_market" || r.sellerType === "pre_owned_dealer" ? 12 + Math.floor(rand() * 3) * 12 : null,
        availability,
        freshness: "demo",
        rawReference: w.reference,
        matchConfidence: 0.95,
        auctionEndsAt: r.sellerType === "marketplace" && rand() < 0.35 ? new Date(anchor + Math.floor(rand() * 96 + 2) * 3_600_000).toISOString() : null,
        firstSeenAt: new Date(firstSeen).toISOString(),
        lastCheckedAt: new Date(anchor - Math.floor(rand() * 10) * 3_600_000).toISOString(),
        lastChangedAt: new Date(lastChange).toISOString(),
        retailer: r,
      });
    }
  }
  history.sort((a, b) => a.observedAt.localeCompare(b.observedAt));
  const state = { listings, history };
  cached = { hour, state };
  return state;
}

export const DEMO_PROVIDERS: ProviderInfo[] = [
  { key: "demo", name: "Demonstration dataset", kind: "manual", status: "healthy", enabled: true, syncIntervalMinutes: 360, rateLimitPerMinute: 0, termsUrl: null, notes: "Synthetic data for previewing ChronoSniper without credentials.", lastSuccessAt: null, lastFailureAt: null, consecutiveFailures: 0 },
  // Real sources are listed so their status is visible, but none is contacted in demo mode.
  ...PROVIDER_SEED.map((p) => ({
    ...p,
    status: (p.kind === "planned" ? "disabled" : "unconfigured") as ProviderInfo["status"],
    lastSuccessAt: null,
    lastFailureAt: null,
    consecutiveFailures: 0,
  })),
];

export function demoSyncLogs(now: Date = new Date()): SyncLog[] {
  const base = Math.floor(now.getTime() / 3_600_000) * 3_600_000;
  return [0, 6, 12, 18].map((h, i) => ({
    id: `demo-log-${i}`,
    providerKey: "demo",
    status: "succeeded" as const,
    trigger: "schedule" as const,
    startedAt: new Date(base - h * 3_600_000).toISOString(),
    finishedAt: new Date(base - h * 3_600_000 + 41_000).toISOString(),
    listingsSeen: 0,
    listingsCreated: 0,
    listingsUpdated: 0,
    priceChanges: 0,
    wentOutOfStock: 0,
    cameBackInStock: 0,
    excluded: 0,
    queuedForReview: 0,
    errorCount: 0,
    errorSummary: "Demo mode: no provider was contacted.",
  }));
}

export const DEMO_MATCH_REVIEWS: MatchReview[] = [];
