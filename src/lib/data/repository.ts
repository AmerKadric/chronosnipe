import "server-only";
import { cache } from "react";
import type { Brand, ListingWithRetailer, MatchReview, PricePoint, ProviderInfo, Retailer, SyncLog, Watch } from "@/lib/domain/types";
import { isDemoMode } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { DEMO_BRANDS, DEMO_MATCH_REVIEWS, DEMO_PROVIDERS, DEMO_RETAILERS, DEMO_WATCHES, REAL_RETAILERS, demoState, demoSyncLogs } from "./demo";
import { mapBrand, mapListing, mapPricePoint, mapProvider, mapRetailer, mapReview, mapSyncLog, mapWatch, type Row } from "./mappers";

export type DataMode = "demo" | "live";

export interface MarketData {
  mode: DataMode;
  brands: Brand[];
  watches: Watch[];
  retailers: Retailer[];
  /** Non-excluded listings joined with their retailer. */
  listings: ListingWithRetailer[];
  history: PricePoint[];
  providers: ProviderInfo[];
  loadError: string | null;
}

function demoData(): MarketData {
  const { listings, history } = demoState();
  return {
    mode: "demo",
    brands: DEMO_BRANDS,
    watches: DEMO_WATCHES,
    retailers: [...DEMO_RETAILERS, ...REAL_RETAILERS],
    listings,
    history,
    providers: DEMO_PROVIDERS,
    loadError: null,
  };
}

/**
 * All market data needed to render a page, loaded once per request.
 *
 * Scale note: this loads the full catalog and listing set, which is right for
 * the initial catalog (tens of references, thousands of observations). Past
 * that, move aggregate queries into SQL views/RPCs (see PROJECT_STATUS.md).
 */
export const getMarketData = cache(async (): Promise<MarketData> => {
  if (isDemoMode()) return demoData();
  const supabase = await createSupabaseServerClient();
  if (!supabase) return demoData();

  const historySince = new Date(Date.now() - 3 * 365 * 86_400_000).toISOString();
  const [brands, watches, retailers, listings, history, providers] = await Promise.all([
    supabase.from("brands").select("*").order("name"),
    supabase.from("watches").select("*, brands(slug, name), watch_specifications(*)").eq("is_active", true).order("collection"),
    supabase.from("retailers").select("*, data_providers(key)").order("name"),
    supabase.from("listings").select("*, data_providers(key)").not("watch_id", "is", null).eq("is_excluded", false).limit(20_000),
    supabase.from("price_history").select("*").gte("observed_at", historySince).order("observed_at").limit(100_000),
    supabase.from("data_providers").select("*").order("name"),
  ]);
  const firstError = [brands, watches, retailers, listings, history, providers].find((r) => r.error)?.error;
  if (firstError) {
    console.error("[market-data] load failed", firstError.message);
    return { mode: "live", brands: [], watches: [], retailers: [], listings: [], history: [], providers: [], loadError: "Market data could not be loaded. Please try again shortly." };
  }

  const retailerList = (retailers.data as Row[]).map(mapRetailer);
  const retailerById = new Map(retailerList.map((r) => [r.id, r]));
  return {
    mode: "live",
    brands: (brands.data as Row[]).map(mapBrand),
    watches: (watches.data as Row[]).map(mapWatch),
    retailers: retailerList,
    listings: (listings.data as Row[])
      .map((r) => {
        const retailer = retailerById.get(r.retailer_id as string);
        return retailer ? { ...mapListing(r), retailer } : null;
      })
      .filter((l): l is ListingWithRetailer => l !== null),
    history: (history.data as Row[]).map(mapPricePoint),
    providers: (providers.data as Row[]).map(mapProvider),
    loadError: null,
  };
});

export async function getSyncLogs(limit = 50): Promise<SyncLog[]> {
  if (isDemoMode()) return demoSyncLogs();
  const supabase = await createSupabaseServerClient();
  if (!supabase) return demoSyncLogs();
  const { data, error } = await supabase
    .from("provider_sync_logs")
    .select("*, data_providers(key)")
    .order("started_at", { ascending: false })
    .limit(limit);
  if (error) return [];
  return (data as Row[]).map(mapSyncLog);
}

export async function getMatchReviews(status: "pending" | "approved" | "rejected" = "pending"): Promise<MatchReview[]> {
  if (isDemoMode()) return DEMO_MATCH_REVIEWS;
  const supabase = await createSupabaseServerClient();
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("product_match_reviews")
    .select("*, data_providers(key)")
    .eq("status", status)
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) return [];
  return (data as Row[]).map(mapReview);
}

/** Listings hidden from the public (excluded), for admin data-quality review. */
export async function getExcludedListings(): Promise<Array<{ id: string; title: string; reason: string | null; url: string; lastCheckedAt: string }>> {
  if (isDemoMode()) return [];
  const supabase = await createSupabaseServerClient();
  if (!supabase) return [];
  const { data } = await supabase.from("listings").select("id, title, exclusion_reason, url, last_checked_at").eq("is_excluded", true).order("last_checked_at", { ascending: false }).limit(200);
  return ((data ?? []) as Row[]).map((r) => ({ id: r.id as string, title: r.title as string, reason: (r.exclusion_reason as string) ?? null, url: r.url as string, lastCheckedAt: r.last_checked_at as string }));
}
