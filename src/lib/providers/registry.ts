// Provider registry: every source ChronoSniper knows about, including the
// ones that are not (yet) connectable. Planned retailers are listed so the
// admin and Retailers pages can show their status honestly.

import { EbayBrowseProvider } from "./ebay";
import { partnerFeedProviders } from "./partner-feed";
import type { ListingProvider } from "./types";
import { PLANNED_RETAILERS } from "@/lib/data/sources";
import { WatchChartsProvider } from "./watchcharts";

class StaticProvider implements ListingProvider {
  rateLimitPerMinute = 0;
  reportsDelistings = false;
  constructor(
    readonly key: string,
    readonly name: string,
    readonly kind: ListingProvider["kind"],
    readonly termsUrl: string | null,
    private readonly reason: string | null,
  ) {}
  unavailableReason() {
    return this.reason;
  }
}

export { PLANNED_RETAILERS };

export function allProviders(fetchImpl?: typeof fetch): { providers: ListingProvider[]; configError: string | null } {
  const feeds = partnerFeedProviders(fetchImpl);
  const providers: ListingProvider[] = [
    new EbayBrowseProvider(fetchImpl),
    new WatchChartsProvider(fetchImpl),
    ...feeds.providers,
    new StaticProvider("manual", "Manual entry", "manual", null, null),
    new StaticProvider("csv_import", "CSV import", "csv", null, null),
    ...PLANNED_RETAILERS.map(
      (r) => new StaticProvider(r.key, r.name, "planned", null, `Not connected. Requires: ${r.path}. ChronoSniper does not scrape retailer websites.`),
    ),
  ];
  return { providers, configError: feeds.error };
}

/** Providers the scheduler should run: listing sources with a search method and no blocking reason. */
export function syncableProviders(fetchImpl?: typeof fetch): ListingProvider[] {
  return allProviders(fetchImpl).providers.filter((p) => typeof p.search === "function" && p.unavailableReason() === null);
}
