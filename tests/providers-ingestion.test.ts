import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ProviderError, backoffDelay, providerFetch } from "@/lib/providers/http";
import { TokenBucket } from "@/lib/providers/rate-limit";
import { EbayBrowseProvider, mapEbayItem } from "@/lib/providers/ebay";
import { csvToListings, parseCsv } from "@/lib/providers/csv";
import { PartnerFeedProvider, mapAvailability, parsePartnerFeeds } from "@/lib/providers/partner-feed";
import { allProviders, syncableProviders } from "@/lib/providers/registry";
import { assertSafeUrl, isSafeUrl } from "@/lib/security/url";
import { emptyStats, healthFromFailures, ingestListings, runProviderSync, type HistoryRow, type IngestionStore, type NewListing, type StoredListing } from "@/lib/ingestion/sync";
import type { ListingProvider, ProviderListing } from "@/lib/providers/types";
import type { ListingCondition, SellerType } from "@/lib/domain/types";
import { brands, catalog, NOW } from "./fixtures";

const noSleep = async () => {};
const json = (body: unknown, status = 200, headers: Record<string, string> = {}) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });

describe("url safety", () => {
  it("rejects non-https, credentials, private hosts and off-list hosts", () => {
    expect(isSafeUrl("http://example.com")).toBe(false);
    expect(isSafeUrl("javascript:alert(1)")).toBe(false);
    expect(isSafeUrl("https://user:pw@example.com")).toBe(false);
    expect(isSafeUrl("https://127.0.0.1/x")).toBe(false);
    expect(isSafeUrl("https://192.168.1.4/x")).toBe(false);
    expect(isSafeUrl("https://localhost/x")).toBe(false);
    expect(() => assertSafeUrl("https://evil.com", { allowedHosts: ["api.ebay.com"] })).toThrow(/allow list/);
    expect(isSafeUrl("https://sub.api.ebay.com/x", { allowedHosts: ["api.ebay.com"] })).toBe(true);
  });
});

describe("providerFetch", () => {
  it("retries 5xx then succeeds", async () => {
    const f = vi.fn().mockResolvedValueOnce(new Response("", { status: 503 })).mockResolvedValueOnce(json({ ok: 1 }));
    const res = await providerFetch("https://api.ebay.com/x", { allowedHosts: ["api.ebay.com"], fetchImpl: f, sleep: noSleep });
    expect(res.ok).toBe(true);
    expect(f).toHaveBeenCalledTimes(2);
  });
  it("does not retry 4xx and classifies auth errors", async () => {
    const f = vi.fn().mockResolvedValue(new Response("", { status: 401 }));
    await expect(providerFetch("https://api.ebay.com/x", { allowedHosts: ["api.ebay.com"], fetchImpl: f, sleep: noSleep })).rejects.toMatchObject({ kind: "auth" });
    expect(f).toHaveBeenCalledTimes(1);
  });
  it("gives up after max attempts on repeated 429", async () => {
    const f = vi.fn().mockImplementation(async () => new Response("", { status: 429, headers: { "retry-after": "1" } }));
    await expect(providerFetch("https://api.ebay.com/x", { allowedHosts: ["api.ebay.com"], fetchImpl: f, sleep: noSleep })).rejects.toMatchObject({ kind: "rate_limited" });
    expect(f).toHaveBeenCalledTimes(3);
  });
  it("times out hung requests", async () => {
    const f = vi.fn().mockImplementation((_u: URL, init: RequestInit) => new Promise((_, reject) => init.signal!.addEventListener("abort", () => reject(Object.assign(new Error("aborted"), { name: "AbortError" })))));
    await expect(providerFetch("https://api.ebay.com/x", { allowedHosts: ["api.ebay.com"], fetchImpl: f, sleep: noSleep, timeoutMs: 5, retry: { maxAttempts: 2, baseDelayMs: 1, maxDelayMs: 1 } })).rejects.toMatchObject({ kind: "timeout" });
  });
  it("refuses hosts outside the allow list without calling fetch", async () => {
    const f = vi.fn();
    await expect(providerFetch("https://evil.example/x", { allowedHosts: ["api.ebay.com"], fetchImpl: f })).rejects.toThrow();
    expect(f).not.toHaveBeenCalled();
  });
  it("honours Retry-After and caps backoff", () => {
    expect(backoffDelay(1, { maxAttempts: 3, baseDelayMs: 500, maxDelayMs: 8000 }, "2")).toBe(2000);
    expect(backoffDelay(10, { maxAttempts: 3, baseDelayMs: 500, maxDelayMs: 8000 })).toBe(8000);
  });
});

describe("rate limiting", () => {
  it("token bucket refills over time", () => {
    let t = 0;
    const b = TokenBucket.perMinute(2, () => t);
    expect(b.tryTake()).toBe(true);
    expect(b.tryTake()).toBe(true);
    expect(b.tryTake()).toBe(false);
    expect(b.waitTime()).toBe(30_000);
    t = 30_000;
    expect(b.tryTake()).toBe(true);
  });
});

describe("eBay adapter", () => {
  beforeEach(() => {
    vi.stubEnv("EBAY_CLIENT_ID", "id");
    vi.stubEnv("EBAY_CLIENT_SECRET", "secret");
  });
  afterEach(() => vi.unstubAllEnvs());

  it("maps item summaries", () => {
    const l = mapEbayItem({ itemId: "v1|1|0", title: "Tissot PRX T137.407.11.041.00", price: { value: "599.99", currency: "USD" }, conditionId: "1000", itemWebUrl: "https://www.ebay.com/itm/1", shippingOptions: [{ shippingCost: { value: "0.00", currency: "USD" } }], buyingOptions: ["FIXED_PRICE"] })!;
    expect(l).toMatchObject({ price: 599.99, condition: "new", shippingCost: 0, retailerSlug: "ebay", auctionEndsAt: null });
  });
  it("treats calculated shipping as unknown and records auction end", () => {
    const l = mapEbayItem({ itemId: "2", title: "x", currentBidPrice: { value: "300", currency: "USD" }, price: { value: "999", currency: "USD" }, itemWebUrl: "https://www.ebay.com/itm/2", shippingOptions: [{ shippingCostType: "CALCULATED" }], buyingOptions: ["AUCTION"], itemEndDate: "2026-12-20T00:00:00Z" })!;
    expect(l.price).toBe(300);
    expect(l.shippingCost).toBeNull();
    expect(l.auctionEndsAt).toBe("2026-12-20T00:00:00Z");
  });
  it("reports unavailable without credentials", () => {
    vi.unstubAllEnvs();
    vi.stubEnv("EBAY_CLIENT_ID", "");
    expect(new EbayBrowseProvider().unavailableReason()).toMatch(/EBAY_CLIENT_ID/);
  });
  it("authenticates then searches", async () => {
    const f = vi.fn().mockResolvedValueOnce(json({ access_token: "tok", expires_in: 7200 })).mockResolvedValueOnce(json({ itemSummaries: [{ itemId: "1", title: "Tissot PRX", price: { value: "500", currency: "USD" }, itemWebUrl: "https://www.ebay.com/itm/1" }] }));
    const p = new EbayBrowseProvider(f as unknown as typeof fetch);
    const res = await p.search({ brandName: "Tissot", reference: "T137.407.11.041.00", model: "PRX" });
    expect(res).toHaveLength(1);
    const [url, init] = f.mock.calls[1];
    expect(String(url)).toContain("category_ids=31387");
    expect((init as RequestInit).headers).toMatchObject({ Authorization: "Bearer tok" });
  });
});

describe("CSV", () => {
  it("parses quoted fields and embedded commas/newlines", () => {
    expect(parseCsv('a,b\n"x, y","he said ""hi""\nthere"\n')).toEqual([["a", "b"], ["x, y", 'he said "hi"\nthere']]);
  });
  it("validates rows and reports line numbers", () => {
    const csv = [
      "external_id,retailer_slug,title,url,price,condition",
      "1,acme,Tissot PRX T137.407.11.041.00,https://acme.com/1,$725.00,new",
      "2,acme,Bad URL,http://acme.com/2,700,new",
      "3,acme,No price,https://acme.com/3,,new",
    ].join("\n");
    const r = csvToListings(csv);
    expect(r.listings).toHaveLength(1);
    expect(r.listings[0].price).toBe(725);
    expect(r.errors.map((e) => e.line)).toEqual([3, 4]);
  });
  it("rejects files missing required columns", () => {
    expect(csvToListings("title,price\nx,1").errors[0].message).toMatch(/external_id/);
  });
});

describe("partner feeds", () => {
  it("validates configuration", () => {
    expect(parsePartnerFeeds("not json").error).toMatch(/JSON/);
    expect(parsePartnerFeeds(JSON.stringify([{ key: "x", name: "X", retailerSlug: "x", url: "http://insecure.com" }])).error).toMatch(/https/);
  });
  it("maps items and filters by reference", async () => {
    const { feeds } = parsePartnerFeeds(JSON.stringify([{ key: "acme", name: "Acme", retailerSlug: "acme", url: "https://feeds.acme.com/f.json", itemsPath: "data.items", fields: { externalId: "sku", title: "name", url: "link", price: "price", reference: "mpn", availability: "stock" } }]));
    const f = vi.fn().mockResolvedValue(json({ data: { items: [
      { sku: "1", name: "Tissot PRX", link: "https://acme.com/1", price: "725.00", mpn: "T137.407.11.041.00", stock: "in stock" },
      { sku: "2", name: "Seiko", link: "https://acme.com/2", price: "400", mpn: "SRPB41", stock: "sold out" },
      { sku: "3", name: "Bad", link: "javascript:alert(1)", price: "1" },
    ] } }));
    const p = new PartnerFeedProvider(feeds[0], f as unknown as typeof fetch);
    const res = await p.search({ brandName: "Tissot", reference: "T137.407.11.041.00", model: "PRX" });
    expect(res).toHaveLength(1);
    expect(res[0]).toMatchObject({ externalId: "1", price: 725, availability: "in_stock" });
    expect(mapAvailability("sold out")).toBe("out_of_stock");
  });
});

describe("registry", () => {
  afterEach(() => vi.unstubAllEnvs());
  it("lists planned retailers as unavailable and never syncs them", () => {
    vi.stubEnv("EBAY_CLIENT_ID", "");
    const { providers } = allProviders();
    const jomashop = providers.find((p) => p.key === "jomashop")!;
    expect(jomashop.kind).toBe("planned");
    expect(jomashop.unavailableReason()).toMatch(/does not scrape/);
    expect(syncableProviders().map((p) => p.key)).not.toContain("jomashop");
    expect(syncableProviders().map((p) => p.key)).not.toContain("ebay_browse");
  });
});

// ---------------------------------------------------------------------------
// Ingestion with an in-memory store
// ---------------------------------------------------------------------------

type MemListing = StoredListing & NewListing & { sellerType: SellerType; condition: ListingCondition };

class MemoryStore implements IngestionStore {
  listings: MemListing[] = [];
  history: HistoryRow[] = [];
  reviews: unknown[] = [];
  logs: Array<{ id: string; status?: string; stats?: unknown }> = [];
  outcomes: Array<{ key: string; ok: boolean }> = [];
  retailers: Record<string, { id: string; sellerType: SellerType }> = { ebay: { id: "r-ebay", sellerType: "marketplace" }, acme: { id: "r-acme", sellerType: "authorized_dealer" } };
  async getRetailer(slug: string) {
    return this.retailers[slug] ?? null;
  }
  async findListing(retailerId: string, externalId: string) {
    return this.listings.find((l) => l.retailerId === retailerId && l.externalId === externalId) ?? null;
  }
  async listingsForWatch(providerKey: string, watchId: string) {
    return this.listings.filter((l) => l.providerKey === providerKey && l.watchId === watchId);
  }
  async insertListing(l: NewListing) {
    const id = `m${this.listings.length + 1}`;
    this.listings.push({ ...l, id, sellerType: "marketplace" });
    return id;
  }
  async updateListing(id: string, patch: Partial<NewListing>) {
    const l = this.listings.find((x) => x.id === id)!;
    const { changed: _changed, ...rest } = patch as Partial<NewListing> & { changed?: boolean };
    void _changed;
    Object.assign(l, rest);
  }
  async insertHistory(rows: HistoryRow[]) {
    this.history.push(...rows);
  }
  async queueReview(r: unknown) {
    this.reviews.push(r);
  }
  async startSyncLog() {
    const id = `log${this.logs.length + 1}`;
    this.logs.push({ id });
    return id;
  }
  async finishSyncLog(id: string, status: string, stats: unknown) {
    Object.assign(this.logs.find((l) => l.id === id)!, { status, stats });
  }
  async recordProviderOutcome(key: string, ok: boolean) {
    this.outcomes.push({ key, ok });
  }
}

const item = (o: Partial<ProviderListing>): ProviderListing => ({ externalId: "e1", retailerSlug: "ebay", title: "Tissot PRX Powermatic 80 T137.407.11.041.00", url: "https://www.ebay.com/itm/1", price: 600, currency: "USD", availability: "in_stock", ...o });

describe("ingestion", () => {
  const ctx = (store: MemoryStore, extra = {}) => ({ store, catalog, brands, now: NOW, stats: emptyStats(), ...extra });

  it("creates matched listings with history and a new_listing change", async () => {
    const store = new MemoryStore();
    const changes = await ingestListings("ebay_browse", [item({})], ctx(store));
    expect(store.listings[0].watchId).toBe("prx-p80-blue");
    expect(store.history).toHaveLength(1);
    expect(changes[0].type).toBe("new_listing");
  });

  it("records history only when price or availability changes", async () => {
    const store = new MemoryStore();
    await ingestListings("ebay_browse", [item({})], ctx(store));
    const c2 = await ingestListings("ebay_browse", [item({})], ctx(store));
    expect(c2).toHaveLength(0);
    expect(store.history).toHaveLength(1);
    const c3 = await ingestListings("ebay_browse", [item({ price: 560 })], ctx(store));
    expect(c3[0]).toMatchObject({ type: "price_change", from: 600, to: 560 });
    expect(store.history).toHaveLength(2);
  });

  it("detects out-of-stock via delisting and back-in-stock", async () => {
    const store = new MemoryStore();
    await ingestListings("ebay_browse", [item({})], ctx(store));
    const gone = await ingestListings("ebay_browse", [], ctx(store, { queriedWatchId: "prx-p80-blue", reportsDelistings: true }));
    expect(gone[0].type).toBe("out_of_stock");
    const back = await ingestListings("ebay_browse", [item({})], ctx(store));
    expect(back.map((c) => c.type)).toContain("back_in_stock");
  });

  it("excludes accessories, queues ambiguous matches, ignores duplicates and rejects unsafe URLs", async () => {
    const store = new MemoryStore();
    const stats = emptyStats();
    await ingestListings(
      "ebay_browse",
      [
        item({ externalId: "strap", title: "Strap only for Tissot PRX T137.407.11.041.00" }),
        item({ externalId: "amb", title: "Tissot PRX Powermatic 80 T137.407.11.041.00 green dial" }),
        item({ externalId: "dup" }),
        item({ externalId: "dup" }),
        item({ externalId: "bad", url: "javascript:alert(1)" }),
        item({ externalId: "unknown-retailer", retailerSlug: "nope" }),
      ],
      { ...ctx(store), stats },
    );
    expect(stats.excluded).toBe(1);
    expect(stats.queuedForReview).toBe(1);
    expect(store.reviews).toHaveLength(1);
    expect(store.listings.find((l) => l.externalId === "amb")!.watchId).toBeNull();
    expect(store.listings.filter((l) => l.externalId === "dup")).toHaveLength(1);
    expect(stats.errorCount).toBe(2);
  });

  it("isolates per-watch failures and reports partial status", async () => {
    const store = new MemoryStore();
    let calls = 0;
    const provider: ListingProvider = {
      key: "flaky", name: "Flaky", kind: "api", termsUrl: null, rateLimitPerMinute: 60, reportsDelistings: false,
      unavailableReason: () => null,
      search: async () => {
        calls++;
        if (calls === 2) throw new ProviderError("HTTP 503", "http", 503, true);
        return [];
      },
    };
    const r = await runProviderSync(provider, { store, catalog, brands });
    expect(r.status).toBe("partial");
    expect(r.stats.errorCount).toBe(1);
    expect(calls).toBe(catalog.length);
    expect(store.logs[0].status).toBe("partial");
  });

  it("stops early on auth failure and records a failed outcome", async () => {
    const store = new MemoryStore();
    const search = vi.fn().mockRejectedValue(new ProviderError("HTTP 401", "auth", 401));
    const provider: ListingProvider = { key: "auth", name: "Auth", kind: "api", termsUrl: null, rateLimitPerMinute: 60, reportsDelistings: false, unavailableReason: () => null, search };
    const r = await runProviderSync(provider, { store, catalog, brands });
    expect(r.status).toBe("failed");
    expect(search).toHaveBeenCalledTimes(1);
    expect(store.outcomes).toEqual([{ key: "auth", ok: false }]);
  });

  it("skips unconfigured providers without calling them", async () => {
    const store = new MemoryStore();
    const search = vi.fn();
    const provider: ListingProvider = { key: "off", name: "Off", kind: "api", termsUrl: null, rateLimitPerMinute: 1, reportsDelistings: false, unavailableReason: () => "missing key", search };
    expect((await runProviderSync(provider, { store, catalog, brands })).status).toBe("skipped");
    expect(search).not.toHaveBeenCalled();
  });

  it("derives provider health", () => {
    expect(healthFromFailures(0, true, false)).toBe("unconfigured");
    expect(healthFromFailures(0, false, true)).toBe("disabled");
    expect(healthFromFailures(1, true, true)).toBe("degraded");
    expect(healthFromFailures(3, true, true)).toBe("failing");
    expect(healthFromFailures(0, true, true)).toBe("healthy");
  });
});
