// WatchCharts API adapter (market valuations, not individual listings).
// Docs: https://watchcharts.com/api  (Professional membership required.)
//   GET /v3/search/watch?brand_name=&reference=   -> watch UUID
//   GET /v3/watch/info?uuid=                       -> details incl. market price
// Limit: 1 request/second per key. Header: x-api-key.
//
// WatchCharts figures are estimated market valuations. They are stored and
// shown separately from observed asking prices and are never written into
// price_history. Response field names below follow the published examples;
// `pickNumber` tolerates the documented variants. Confirm against the docs for
// your membership level before enabling in production.

import { serverEnv } from "@/lib/env";
import { ProviderError, providerFetch, readJson } from "./http";
import { TokenBucket } from "./rate-limit";
import type { ListingProvider, ProviderHealth } from "./types";

const HOSTS = ["api.watchcharts.com"];

export interface Valuation {
  source: "watchcharts";
  uuid: string;
  marketPrice: number | null;
  retailPrice: number | null;
  currency: string;
  fetchedAt: string;
}

function pickNumber(obj: Record<string, unknown>, keys: string[]): number | null {
  for (const k of keys) {
    const v = obj[k];
    const n = typeof v === "string" ? Number(v) : typeof v === "number" ? v : NaN;
    if (Number.isFinite(n) && n > 0) return n;
  }
  return null;
}

export class WatchChartsProvider implements ListingProvider {
  key = "watchcharts";
  name = "WatchCharts API";
  kind = "api" as const;
  termsUrl = "https://watchcharts.com/api/license";
  rateLimitPerMinute = 60;
  reportsDelistings = false;
  private bucket = TokenBucket.perMinute(60);

  constructor(private readonly fetchImpl: typeof fetch = fetch) {}

  unavailableReason(): string | null {
    return serverEnv().WATCHCHARTS_API_KEY ? null : "Set WATCHCHARTS_API_KEY (Professional membership) to enable market valuations.";
  }

  private async get<T>(path: string): Promise<T> {
    const env = serverEnv();
    if (!env.WATCHCHARTS_API_KEY) throw new ProviderError("WatchCharts key missing", "config");
    await this.bucket.take();
    const res = await providerFetch(`${env.WATCHCHARTS_API_BASE}${path}`, {
      allowedHosts: HOSTS,
      headers: { "x-api-key": env.WATCHCHARTS_API_KEY },
      fetchImpl: this.fetchImpl,
    });
    return readJson<T>(res);
  }

  async valuation(brandName: string, reference: string): Promise<Valuation | null> {
    const search = await this.get<{ results?: Array<{ uuid: string }> } | Array<{ uuid: string }>>(
      `/v3/search/watch?${new URLSearchParams({ brand_name: brandName, reference })}`,
    );
    const results = Array.isArray(search) ? search : (search.results ?? []);
    const uuid = results[0]?.uuid;
    if (!uuid) return null;
    const info = await this.get<Record<string, unknown>>(`/v3/watch/info?${new URLSearchParams({ uuid })}`);
    return {
      source: "watchcharts",
      uuid,
      marketPrice: pickNumber(info, ["market_price", "market_price_usd", "price"]),
      retailPrice: pickNumber(info, ["retail_price", "retail_price_usd", "msrp"]),
      currency: typeof info.currency === "string" ? info.currency : "USD",
      fetchedAt: new Date().toISOString(),
    };
  }

  async healthCheck(): Promise<ProviderHealth> {
    const reason = this.unavailableReason();
    if (reason) return { ok: false, latencyMs: null, message: reason };
    const t = Date.now();
    try {
      await this.get(`/v3/search/watch?${new URLSearchParams({ brand_name: "Tissot", reference: "T137.407.11.041.00" })}`);
      return { ok: true, latencyMs: Date.now() - t, message: "Search endpoint reachable" };
    } catch (e) {
      return { ok: false, latencyMs: Date.now() - t, message: (e as Error).message };
    }
  }
}
