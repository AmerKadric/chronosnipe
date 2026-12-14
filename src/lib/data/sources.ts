// Seed definitions for data providers and real retailers. Used by demo mode
// (to show integration status honestly) and rendered into supabase/seed.sql.
// Real retailers carry no listings or prices until a provider supplies them.
// Keep this file free of runtime "@/" imports: scripts/generate-seed.ts loads it with plain Node.

import type { ProviderInfo, SellerType } from "@/lib/domain/types";

/** Retailers we would like to cover. None offers a public listings API; each needs a partner or affiliate feed agreement. */
export const PLANNED_RETAILERS: Array<{ key: string; name: string; retailerSlug: string; path: string }> = [
  { key: "jomashop", name: "Jomashop", retailerSlug: "jomashop", path: "Affiliate product feed (e.g. via an affiliate network) once approved" },
  { key: "ashford", name: "Ashford", retailerSlug: "ashford", path: "Affiliate product feed once approved" },
  { key: "chrono24", name: "Chrono24", retailerSlug: "chrono24", path: "Chrono24 partner/affiliate programme; no public listings API" },
  { key: "creationwatches", name: "CreationWatches", retailerSlug: "creationwatches", path: "Affiliate product feed once approved" },
  { key: "macys", name: "Macy's", retailerSlug: "macys", path: "Affiliate product feed once approved" },
];

export interface ProviderSeed {
  key: string;
  name: string;
  kind: ProviderInfo["kind"];
  enabled: boolean;
  syncIntervalMinutes: number;
  rateLimitPerMinute: number;
  termsUrl: string | null;
  notes: string;
}

export const PROVIDER_SEED: ProviderSeed[] = [
  { key: "ebay_browse", name: "eBay Browse API", kind: "api", enabled: true, syncIntervalMinutes: 360, rateLimitPerMinute: 60, termsUrl: "https://developer.ebay.com/join/api-license-agreement", notes: "Official eBay Browse API (OAuth client credentials). Listings are asking prices from marketplace sellers." },
  { key: "watchcharts", name: "WatchCharts API", kind: "api", enabled: false, syncIntervalMinutes: 1440, rateLimitPerMinute: 60, termsUrl: "https://watchcharts.com/api/license", notes: "Licensed market valuations. Not a listings source; used for reference data only once licensed." },
  { key: "manual", name: "Manual entry", kind: "manual", enabled: true, syncIntervalMinutes: 360, rateLimitPerMinute: 60, termsUrl: null, notes: "Listings entered by administrators from retailer pages they have checked." },
  { key: "csv_import", name: "CSV import", kind: "csv", enabled: true, syncIntervalMinutes: 360, rateLimitPerMinute: 60, termsUrl: null, notes: "Bulk listings uploaded by administrators, e.g. from an approved affiliate export." },
  ...PLANNED_RETAILERS.map((r) => ({
    key: r.key,
    name: r.name,
    kind: "planned" as const,
    enabled: false,
    syncIntervalMinutes: 360,
    rateLimitPerMinute: 30,
    termsUrl: null,
    notes: `Not connected. Requires: ${r.path}. ChronoSniper does not scrape retailer websites.`,
  })),
];

export interface RetailerSeed {
  slug: string;
  name: string;
  websiteUrl: string;
  sellerType: SellerType;
  reliabilityScore: number;
  affiliateProgram: string | null;
  providerKey: string;
}

// Reliability starts neutral (0.5) except where documented policies justify
// otherwise; admins should review these. eBay is lower because sellers vary.
export const RETAILER_SEED: RetailerSeed[] = [
  { slug: "ebay", name: "eBay", websiteUrl: "https://www.ebay.com", sellerType: "marketplace", reliabilityScore: 0.6, affiliateProgram: "eBay Partner Network", providerKey: "ebay_browse" },
  { slug: "jomashop", name: "Jomashop", websiteUrl: "https://www.jomashop.com", sellerType: "grey_market", reliabilityScore: 0.5, affiliateProgram: null, providerKey: "jomashop" },
  { slug: "ashford", name: "Ashford", websiteUrl: "https://www.ashford.com", sellerType: "grey_market", reliabilityScore: 0.5, affiliateProgram: null, providerKey: "ashford" },
  { slug: "chrono24", name: "Chrono24", websiteUrl: "https://www.chrono24.com", sellerType: "marketplace", reliabilityScore: 0.5, affiliateProgram: null, providerKey: "chrono24" },
  { slug: "creationwatches", name: "CreationWatches", websiteUrl: "https://www.creationwatches.com", sellerType: "grey_market", reliabilityScore: 0.5, affiliateProgram: null, providerKey: "creationwatches" },
  { slug: "macys", name: "Macy's", websiteUrl: "https://www.macys.com", sellerType: "authorized_dealer", reliabilityScore: 0.5, affiliateProgram: null, providerKey: "macys" },
];
