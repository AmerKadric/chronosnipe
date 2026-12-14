// Partner feeds: authorized-retailer product APIs and approved affiliate
// product feeds (CJ, Rakuten, Awin, Impact, direct retailer exports).
//
// Feeds are configured, not hard-coded, because each requires its own
// agreement. PARTNER_FEEDS is a JSON array:
//   [{
//     "key": "acme_ad_feed",              // provider key (a-z0-9_)
//     "name": "Acme Watches (AD) feed",
//     "kind": "affiliate_feed" | "api",
//     "retailerSlug": "acme-watches",     // must exist in the retailers table
//     "url": "https://feeds.example.com/acme.json",
//     "format": "json" | "csv",
//     "authHeader": "Authorization",      // optional
//     "authEnv": "ACME_FEED_TOKEN",       // optional: env var holding the header value
//     "itemsPath": "products",            // json only: dotted path to the array
//     "fields": { "externalId": "sku", "title": "name", "url": "link", "price": "sale_price",
//                 "reference": "mpn", "brand": "brand", "availability": "availability",
//                 "shipping": "shipping_cost", "affiliateUrl": "click_url" }
//   }]
// The feed host is the only host the adapter may contact.

import { z } from "zod";
import type { Availability } from "@/lib/domain/types";
import { serverEnv } from "@/lib/env";
import { classifyCondition, normalizeReference } from "@/lib/matching/normalize";
import { isSafeUrl } from "@/lib/security/url";
import { csvToListings } from "./csv";
import { ProviderError, providerFetch, readJson } from "./http";
import { TokenBucket } from "./rate-limit";
import type { ListingProvider, ProviderHealth, ProviderListing, ProviderQuery } from "./types";

const feedSchema = z.object({
  key: z.string().regex(/^[a-z0-9_]+$/),
  name: z.string().min(1),
  kind: z.enum(["affiliate_feed", "api"]).default("affiliate_feed"),
  retailerSlug: z.string().regex(/^[a-z0-9-]+$/),
  url: z.string().refine((u) => isSafeUrl(u), "feed url must be public https"),
  format: z.enum(["json", "csv"]).default("json"),
  authHeader: z.string().optional(),
  authEnv: z.string().regex(/^[A-Z0-9_]+$/).optional(),
  itemsPath: z.string().optional(),
  termsUrl: z.string().url().optional(),
  fields: z
    .object({
      externalId: z.string().default("id"),
      title: z.string().default("title"),
      url: z.string().default("url"),
      price: z.string().default("price"),
      currency: z.string().optional(),
      reference: z.string().optional(),
      brand: z.string().optional(),
      availability: z.string().optional(),
      shipping: z.string().optional(),
      affiliateUrl: z.string().optional(),
      condition: z.string().optional(),
    })
    .default({ externalId: "id", title: "title", url: "url", price: "price" }),
});
export type PartnerFeedConfig = z.infer<typeof feedSchema>;

export function parsePartnerFeeds(raw: string | undefined): { feeds: PartnerFeedConfig[]; error: string | null } {
  if (!raw) return { feeds: [], error: null };
  try {
    const parsed = z.array(feedSchema).safeParse(JSON.parse(raw));
    if (!parsed.success) return { feeds: [], error: `PARTNER_FEEDS invalid: ${parsed.error.issues[0]?.message}` };
    return { feeds: parsed.data, error: null };
  } catch {
    return { feeds: [], error: "PARTNER_FEEDS is not valid JSON" };
  }
}

function getPath(obj: unknown, path: string | undefined): unknown {
  if (!path) return obj;
  return path.split(".").reduce<unknown>((o, k) => (o && typeof o === "object" ? (o as Record<string, unknown>)[k] : undefined), obj);
}

export function mapAvailability(v: unknown): Availability {
  const s = String(v ?? "").toLowerCase().replace(/[^a-z]/g, "");
  if (["instock", "available", "true", "yes", "1"].includes(s)) return "in_stock";
  if (["outofstock", "soldout", "unavailable", "false", "no", "0"].includes(s)) return "out_of_stock";
  if (["limited", "lowstock", "limitedavailability"].includes(s)) return "limited";
  if (["preorder", "backorder"].includes(s)) return "preorder";
  return "unknown";
}

export class PartnerFeedProvider implements ListingProvider {
  readonly key: string;
  readonly name: string;
  readonly kind: "affiliate_feed" | "api";
  readonly termsUrl: string | null;
  rateLimitPerMinute = 6;
  reportsDelistings = true;
  private cache: { at: number; items: ProviderListing[] } | null = null;
  private bucket = TokenBucket.perMinute(6);
  private host: string;

  constructor(
    private readonly cfg: PartnerFeedConfig,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {
    this.key = cfg.key;
    this.name = cfg.name;
    this.kind = cfg.kind;
    this.termsUrl = cfg.termsUrl ?? null;
    this.host = new URL(cfg.url).hostname;
  }

  unavailableReason(): string | null {
    if (this.cfg.authEnv && !process.env[this.cfg.authEnv]) return `Set ${this.cfg.authEnv} to authenticate this feed.`;
    return null;
  }

  /** Feeds are downloaded once per sync run and filtered locally per reference. */
  private async loadAll(): Promise<ProviderListing[]> {
    if (this.cache && Date.now() - this.cache.at < 10 * 60_000) return this.cache.items;
    await this.bucket.take();
    const headers: Record<string, string> = {};
    if (this.cfg.authHeader && this.cfg.authEnv) headers[this.cfg.authHeader] = process.env[this.cfg.authEnv] ?? "";
    const res = await providerFetch(this.cfg.url, { allowedHosts: [this.host], headers, timeoutMs: 30_000, fetchImpl: this.fetchImpl });
    let items: ProviderListing[];
    if (this.cfg.format === "csv") {
      items = csvToListings(await res.text()).listings.map((l) => ({ ...l, retailerSlug: this.cfg.retailerSlug }));
    } else {
      const body = await readJson<unknown>(res);
      const arr = getPath(body, this.cfg.itemsPath);
      if (!Array.isArray(arr)) throw new ProviderError("Feed items path did not resolve to an array", "parse");
      items = arr.map((raw) => this.mapItem(raw as Record<string, unknown>)).filter((x): x is ProviderListing => x !== null);
    }
    this.cache = { at: Date.now(), items };
    return items;
  }

  mapItem(raw: Record<string, unknown>): ProviderListing | null {
    const f = this.cfg.fields;
    const str = (k?: string) => (k && raw[k] !== undefined && raw[k] !== null ? String(raw[k]) : null);
    const price = Number(String(str(f.price) ?? "").replace(/[^0-9.]/g, ""));
    const url = str(f.url);
    const id = str(f.externalId);
    const title = str(f.title);
    if (!id || !title || !url || !isSafeUrl(url) || !Number.isFinite(price) || price <= 0) return null;
    const affiliate = str(f.affiliateUrl);
    const shipping = str(f.shipping);
    return {
      externalId: id,
      retailerSlug: this.cfg.retailerSlug,
      title,
      url,
      affiliateUrl: affiliate && isSafeUrl(affiliate) ? affiliate : null,
      price,
      currency: (str(f.currency) ?? "USD").toUpperCase().slice(0, 3),
      shippingCost: shipping !== null && Number.isFinite(Number(shipping)) ? Number(shipping) : null,
      brand: str(f.brand),
      reference: str(f.reference),
      condition: classifyCondition(`${str(f.condition) ?? ""} ${title}`),
      availability: f.availability ? mapAvailability(raw[f.availability]) : "unknown",
    };
  }

  async search(query: ProviderQuery): Promise<ProviderListing[]> {
    const all = await this.loadAll();
    const want = normalizeReference(query.reference);
    return all.filter((l) => {
      if (l.reference && normalizeReference(l.reference) === want) return true;
      return normalizeReference(l.title).includes(want);
    });
  }

  async healthCheck(): Promise<ProviderHealth> {
    const t = Date.now();
    try {
      const items = await this.loadAll();
      return { ok: true, latencyMs: Date.now() - t, message: `${items.length} items in feed` };
    } catch (e) {
      return { ok: false, latencyMs: Date.now() - t, message: (e as Error).message };
    }
  }
}

export function partnerFeedProviders(fetchImpl?: typeof fetch): { providers: PartnerFeedProvider[]; error: string | null } {
  const { feeds, error } = parsePartnerFeeds(serverEnv().PARTNER_FEEDS);
  return { providers: feeds.map((f) => new PartnerFeedProvider(f, fetchImpl)), error };
}
