import { describe, expect, it } from "vitest";
import { safeNextPath } from "@/lib/auth/redirect";
import { DEMO_WATCHES, demoState } from "@/lib/data/demo";
import type { MarketSummary } from "@/lib/domain/types";
import { indexMarket, summarize } from "@/lib/market/analytics";
import { exploreWatches, filtersToQuery, listingPasses, paginate, parseFilters, textScore } from "@/lib/market/explore";
import { AD, GREY, listing, NOW, USED } from "./fixtures";

const prx = DEMO_WATCHES.find((w) => w.reference === "T137.407.11.041.00")!;
const srpb41 = DEMO_WATCHES.find((w) => w.reference === "SRPB41")!;

describe("explore filters from URL params", () => {
  it("parses lists, numbers and defaults, and drops invalid values", () => {
    const f = parseFilters({ brand: "tissot,seiko", movement: "automatic,bogus", min: "200", max: "-5", sort: "nope", page: "0" });
    expect(f.brand).toEqual(["tissot", "seiko"]);
    expect(f.movement).toEqual([]); // one invalid value invalidates the list rather than half-applying it
    expect(f.min).toBe(200);
    expect(f.max).toBeUndefined();
    expect(f.sort).toBe("relevance");
    expect(f.page).toBe(1);
  });

  it("round-trips through the query string, omitting defaults", () => {
    const f = parseFilters({ brand: "tissot", min: "300", sort: "price_asc" });
    const q = filtersToQuery(f);
    expect(q).toBe("brand=tissot&min=300&sort=price_asc");
    expect(parseFilters(Object.fromEntries(new URLSearchParams(q)))).toEqual(f);
  });
});

describe("text search", () => {
  it("ranks a reference match above a name match and rejects non-matches", () => {
    expect(textScore(prx, "T137.407")).toBe(3);
    expect(textScore(prx, "tissot prx")).toBe(2);
    expect(textScore(prx, "seiko")).toBe(0);
  });
});

describe("listing-level filters", () => {
  const base = parseFilters({});
  it("hides out-of-stock listings unless availability is filtered explicitly", () => {
    const oos = listing({ price: 500, retailer: AD, availability: "out_of_stock" });
    expect(listingPasses(oos, base)).toBe(false);
    expect(listingPasses(oos, parseFilters({ avail: "out_of_stock" }))).toBe(true);
  });
  it("authorized-only keeps ADs and boutiques, not grey or pre-owned dealers", () => {
    const f = parseFilters({ ad: "1" });
    expect(listingPasses(listing({ price: 1, retailer: AD }), f)).toBe(true);
    expect(listingPasses(listing({ price: 1, retailer: GREY }), f)).toBe(false);
    expect(listingPasses(listing({ price: 1, retailer: USED }), f)).toBe(false);
  });
});

describe("exploreWatches", () => {
  const listings = [
    listing({ watchId: prx.id, price: 600, retailer: AD }),
    listing({ watchId: prx.id, price: 520, retailer: GREY }),
    listing({ watchId: srpb41.id, price: 380, retailer: AD }),
  ];
  const idx = indexMarket(listings, []);
  const summaries = new Map<string, MarketSummary>(DEMO_WATCHES.map((w) => [w.id, summarize(w, idx, NOW)]));

  it("uses the best price among listings that pass the filters", () => {
    const all = exploreWatches(DEMO_WATCHES, idx.listingsByWatch, summaries, parseFilters({ brand: "tissot" }));
    expect(all.find((r) => r.watch.id === prx.id)?.bestPrice).toBe(520);
    const adOnly = exploreWatches(DEMO_WATCHES, idx.listingsByWatch, summaries, parseFilters({ brand: "tissot", ad: "1" }));
    expect(adOnly.map((r) => r.watch.id)).toEqual([prx.id]);
    expect(adOnly[0].bestPrice).toBe(600);
  });

  it("applies the price range to the best matching price and sorts by price", () => {
    const rows = exploreWatches(DEMO_WATCHES, idx.listingsByWatch, summaries, parseFilters({ max: "550", sort: "price_asc" }));
    expect(rows.map((r) => r.bestPrice)).toEqual([380, 520]);
  });

  it("never treats a variant as a match for another reference", () => {
    const rows = exploreWatches(DEMO_WATCHES, idx.listingsByWatch, summaries, parseFilters({ ref: "T137.410" }));
    expect(rows.every((r) => r.watch.reference.startsWith("T137.410"))).toBe(true);
  });

  it("paginates and clamps out-of-range pages", () => {
    const p = paginate(Array.from({ length: 30 }, (_, i) => i), 9, 12);
    expect(p).toMatchObject({ page: 3, pages: 3, total: 30 });
    expect(p.items).toEqual([24, 25, 26, 27, 28, 29]);
  });
});

describe("demo data", () => {
  it("is deterministic within the hour and labeled as demo", () => {
    const a = demoState(NOW);
    const b = demoState(new Date(NOW.getTime() + 60_000));
    expect(a.listings.map((l) => l.price)).toEqual(b.listings.map((l) => l.price));
    expect(a.listings.every((l) => l.freshness === "demo" && l.retailer.name.includes("(demo)"))).toBe(true);
    expect(a.history.every((p) => new Date(p.observedAt) <= NOW)).toBe(true);
  });
});

describe("post-login redirect", () => {
  it("only allows same-site relative paths", () => {
    expect(safeNextPath("/watchlist?list=1")).toBe("/watchlist?list=1");
    for (const bad of ["https://evil.example", "//evil.example", "/\\evil.example", "javascript:alert(1)", undefined, 42]) {
      expect(safeNextPath(bad)).toBe("/");
    }
  });
});
