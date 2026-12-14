// eBay Browse API adapter.
// Docs: https://developer.ebay.com/api-docs/buy/browse/resources/item_summary/methods/search
// Uses the client-credentials OAuth flow (application token, public data only).
// Respect eBay API License Agreement: display eBay data with attribution, link
// back to the item, and refresh cached data within the allowed window.

import { serverEnv } from "@/lib/env";
import type { Availability, ListingCondition } from "@/lib/domain/types";
import { classifyCondition } from "@/lib/matching/normalize";
import { ProviderError, providerFetch, readJson } from "./http";
import { TokenBucket } from "./rate-limit";
import type { ListingProvider, ProviderHealth, ProviderListing, ProviderQuery } from "./types";

const HOSTS = ["api.ebay.com"];
const WRISTWATCHES_CATEGORY = "31387";

interface EbayItemSummary {
  itemId: string;
  title: string;
  price?: { value: string; currency: string };
  shippingOptions?: Array<{ shippingCost?: { value: string; currency: string }; shippingCostType?: string }>;
  condition?: string;
  conditionId?: string;
  itemWebUrl: string;
  itemAffiliateWebUrl?: string;
  buyingOptions?: string[];
  itemEndDate?: string;
  currentBidPrice?: { value: string; currency: string };
}

interface EbaySearchResponse {
  itemSummaries?: EbayItemSummary[];
  total?: number;
}

/** eBay condition IDs: https://developer.ebay.com/devzone/finding/callref/Enums/conditionIdList.html */
export function mapEbayCondition(conditionId: string | undefined, conditionText: string | undefined): ListingCondition {
  switch (conditionId) {
    case "1000":
      return "new";
    case "1500":
    case "1750":
      return "unworn";
    case "2750":
      return "pre_owned_excellent";
    case "3000":
      return classifyCondition(`pre-owned ${conditionText ?? ""}`);
    case "7000":
      return "unknown"; // for parts; excluded by the matcher via title in most cases
    default:
      return conditionText ? classifyCondition(conditionText) : "unknown";
  }
}

export function mapEbayItem(item: EbayItemSummary): ProviderListing | null {
  const isAuction = item.buyingOptions?.includes("AUCTION") && !item.buyingOptions?.includes("FIXED_PRICE");
  const priceObj = isAuction ? (item.currentBidPrice ?? item.price) : item.price;
  const price = priceObj ? Number(priceObj.value) : NaN;
  if (!Number.isFinite(price) || price <= 0) return null;
  const ship = item.shippingOptions?.[0];
  const shippingCost = ship?.shippingCostType === "CALCULATED" ? null : ship?.shippingCost ? Number(ship.shippingCost.value) : null;
  const availability: Availability = "in_stock";
  return {
    externalId: item.itemId,
    retailerSlug: "ebay",
    title: item.title,
    url: item.itemWebUrl,
    affiliateUrl: item.itemAffiliateWebUrl ?? null,
    price,
    currency: priceObj!.currency,
    shippingCost,
    condition: mapEbayCondition(item.conditionId, item.condition),
    conditionText: item.condition ?? null,
    sellerType: "marketplace",
    warranty: "unknown",
    availability,
    auctionEndsAt: isAuction ? (item.itemEndDate ?? null) : null,
  };
}

export class EbayBrowseProvider implements ListingProvider {
  key = "ebay_browse";
  name = "eBay Browse API";
  kind = "api" as const;
  termsUrl = "https://developer.ebay.com/join/api-license-agreement";
  rateLimitPerMinute = 60;
  reportsDelistings = true;

  private token: { value: string; expiresAt: number } | null = null;
  private bucket = TokenBucket.perMinute(this.rateLimitPerMinute);

  constructor(private readonly fetchImpl: typeof fetch = fetch) {}

  unavailableReason(): string | null {
    const env = serverEnv();
    if (!env.EBAY_CLIENT_ID || !env.EBAY_CLIENT_SECRET) return "Set EBAY_CLIENT_ID and EBAY_CLIENT_SECRET to enable eBay listings.";
    return null;
  }

  private async accessToken(): Promise<string> {
    if (this.token && this.token.expiresAt > Date.now() + 60_000) return this.token.value;
    const env = serverEnv();
    if (!env.EBAY_CLIENT_ID || !env.EBAY_CLIENT_SECRET) throw new ProviderError("eBay credentials missing", "config");
    const basic = Buffer.from(`${env.EBAY_CLIENT_ID}:${env.EBAY_CLIENT_SECRET}`).toString("base64");
    const res = await providerFetch("https://api.ebay.com/identity/v1/oauth2/token", {
      allowedHosts: HOSTS,
      method: "POST",
      headers: { Authorization: `Basic ${basic}`, "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "client_credentials", scope: "https://api.ebay.com/oauth/api_scope" }),
      fetchImpl: this.fetchImpl,
    });
    const json = await readJson<{ access_token: string; expires_in: number }>(res);
    if (!json.access_token) throw new ProviderError("eBay token response missing access_token", "auth");
    this.token = { value: json.access_token, expiresAt: Date.now() + json.expires_in * 1000 };
    return this.token.value;
  }

  async search(query: ProviderQuery): Promise<ProviderListing[]> {
    const env = serverEnv();
    await this.bucket.take();
    const token = await this.accessToken();
    const params = new URLSearchParams({
      q: `${query.brandName} ${query.reference}`,
      category_ids: WRISTWATCHES_CATEGORY,
      limit: "50",
      filter: ["buyingOptions:{FIXED_PRICE|AUCTION}", "priceCurrency:USD", query.maxPrice ? `price:[..${Math.round(query.maxPrice)}]` : null]
        .filter(Boolean)
        .join(","),
    });
    const headers: Record<string, string> = {
      Authorization: `Bearer ${token}`,
      "X-EBAY-C-MARKETPLACE-ID": env.EBAY_MARKETPLACE_ID,
    };
    if (env.EBAY_AFFILIATE_CAMPAIGN_ID) headers["X-EBAY-C-ENDUSERCTX"] = `affiliateCampaignId=${env.EBAY_AFFILIATE_CAMPAIGN_ID}`;
    const res = await providerFetch(`https://api.ebay.com/buy/browse/v1/item_summary/search?${params}`, {
      allowedHosts: HOSTS,
      headers,
      fetchImpl: this.fetchImpl,
    });
    const json = await readJson<EbaySearchResponse>(res);
    return (json.itemSummaries ?? []).map(mapEbayItem).filter((x): x is ProviderListing => x !== null);
  }

  async healthCheck(): Promise<ProviderHealth> {
    const reason = this.unavailableReason();
    if (reason) return { ok: false, latencyMs: null, message: reason };
    const t = Date.now();
    try {
      await this.accessToken();
      return { ok: true, latencyMs: Date.now() - t, message: "OAuth token issued" };
    } catch (e) {
      return { ok: false, latencyMs: Date.now() - t, message: (e as Error).message };
    }
  }
}
