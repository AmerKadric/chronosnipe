import { describe, expect, it } from "vitest";
import { classify, scoreListing } from "@/lib/scoring/deal-score";
import { dailySeries, estimateTotalCost, median, observedLow, percentile, segmentOf, windowChangePct } from "@/lib/pricing/stats";
import { AD, GREY, NOW, USED, listing, point } from "./fixtures";

describe("stats", () => {
  it("median and percentile", () => {
    expect(median([])).toBeNull();
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 2, 3])).toBe(2.5);
    expect(percentile([0, 10], 0.25)).toBe(2.5);
  });
  it("segments by condition and seller", () => {
    expect(segmentOf("new", "authorized_dealer")).toBe("new_authorized");
    expect(segmentOf("unworn", "grey_market")).toBe("new_grey");
    expect(segmentOf("pre_owned_good", "authorized_dealer")).toBe("pre_owned");
  });
});

describe("estimateTotalCost", () => {
  it("adds shipping and tax when known", () => {
    const c = estimateTotalCost({ price: 1000, shippingCost: 20, retailer: { collectsSalesTax: true, defaultShipping: null } }, 8);
    expect(c).toEqual({ price: 1000, shipping: 20, tax: 80, total: 1100, isPartial: false });
  });
  it("leaves tax unknown (not zero) when no rate is set", () => {
    const c = estimateTotalCost({ price: 1000, shippingCost: null, retailer: { collectsSalesTax: true, defaultShipping: 0 } }, null);
    expect(c.tax).toBeNull();
    expect(c.isPartial).toBe(true);
    expect(c.total).toBe(1000);
  });
  it("uses zero tax only when the retailer does not collect it", () => {
    expect(estimateTotalCost({ price: 500, shippingCost: 0, retailer: { collectsSalesTax: false, defaultShipping: null } }, 8).tax).toBe(0);
  });
});

describe("history", () => {
  // Listing A: 700 (40d ago) -> 650 (10d ago). Listing B: 680 (40d ago) -> out of stock (5d ago) -> 640 (1d ago).
  const pts = [
    point({ listingId: "A", price: 700, daysAgo: 40 }),
    point({ listingId: "B", price: 680, daysAgo: 40 }),
    point({ listingId: "A", price: 650, daysAgo: 10 }),
    point({ listingId: "B", price: 600, daysAgo: 5, availability: "out_of_stock" }),
    point({ listingId: "B", price: 640, daysAgo: 1 }),
  ];
  it("carries each listing's last observed price forward, one point per day", () => {
    const s = dailySeries(pts, "all", NOW);
    expect(s[0]).toMatchObject({ low: 680, median: 690, observations: 2 });
    const d20 = s.find((d) => d.day === new Date(NOW.getTime() - 20 * 86_400_000).toISOString().slice(0, 10))!;
    expect(d20).toMatchObject({ low: 680, observations: 2 });
  });
  it("drops listings while out of stock", () => {
    const d3 = dailySeries(pts, "all", NOW).find((d) => d.day === new Date(NOW.getTime() - 3 * 86_400_000).toISOString().slice(0, 10))!;
    expect(d3).toMatchObject({ low: 650, observations: 1 });
  });
  it("does not plot days before the first observation", () => {
    expect(dailySeries(pts, "all", NOW)[0].day).toBe(new Date(NOW.getTime() - 40 * 86_400_000).toISOString().slice(0, 10));
    expect(dailySeries([], "all", NOW)).toEqual([]);
  });
  it("filters by range", () => {
    expect(dailySeries(pts, "7d", NOW)).toHaveLength(8);
    expect(dailySeries(pts, "all", NOW)).toHaveLength(41);
  });
  it("ignores out-of-stock observations for lows", () => {
    expect(observedLow(pts)?.price).toBe(640);
  });
  it("computes window change only with two or more days", () => {
    // 30 days ago the low was 680 (B); today it is 640 (B back in stock).
    expect(windowChangePct(pts, 30, NOW)).toBeCloseTo(-5.88, 1);
    expect(windowChangePct([point({ price: 1, daysAgo: 0 })], 30, NOW)).toBeNull();
  });
});

describe("deal scoring", () => {
  const comparables = [listing({ price: 800, retailer: AD }), listing({ price: 820, retailer: AD }), listing({ price: 790, retailer: AD }), listing({ price: 810, retailer: AD })];
  const history = Array.from({ length: 10 }, (_, i) => point({ price: 800 + (i % 3) * 10, daysAgo: i * 5 + 1 }));

  it("refuses to score without comparable data", () => {
    const l = listing({ price: 500, retailer: AD });
    const s = scoreListing(l, { currentListings: [l], history: [], now: NOW });
    expect(s.score).toBeNull();
    expect(s.classification).toBeNull();
    expect(s.confidence).toBe("insufficient");
  });

  it("does not treat a big MSRP discount as evidence (MSRP is not an input)", () => {
    const l = listing({ price: 805, retailer: AD });
    const s = scoreListing(l, { currentListings: [...comparables, l], history, now: NOW });
    expect(s.components.map((c) => c.key)).not.toContain("msrp");
    expect(s.classification).not.toBe("exceptional");
  });

  it("rewards a price well under comparables with high confidence", () => {
    const l = listing({ price: 680, retailer: AD });
    const s = scoreListing(l, { currentListings: [...comparables, l], history, now: NOW });
    expect(s.confidence).toBe("high");
    expect(s.score!).toBeGreaterThanOrEqual(85);
    expect(s.classification).toBe("exceptional");
    expect(s.components.every((c) => c.detail.length > 0)).toBe(true);
  });

  it("classifies an over-median price as above market", () => {
    const l = listing({ price: 960, retailer: AD, warranty: "none" });
    const s = scoreListing(l, { currentListings: [...comparables, l], history, now: NOW });
    expect(s.classification).toBe("above_market");
  });

  it("compares only within the same segment", () => {
    const used = listing({ price: 600, retailer: USED, condition: "pre_owned_good" });
    const s = scoreListing(used, { currentListings: [...comparables, used], history, now: NOW });
    // New AD listings are not comparables for a pre-owned watch.
    expect(s.comparableCount).toBe(0);
    expect(s.confidence).toBe("insufficient");
  });

  it("is medium confidence with current data only, and rescales", () => {
    const l = listing({ price: 700, retailer: AD });
    const s = scoreListing(l, { currentListings: [...comparables, l], history: [], now: NOW });
    expect(s.confidence).toBe("medium");
    expect(s.score).not.toBeNull();
  });

  it("penalizes stale listings and missing warranty", () => {
    const fresh = listing({ price: 700, retailer: GREY, warranty: "manufacturer" });
    const stale = listing({ price: 700, retailer: GREY, warranty: "none", lastCheckedAt: new Date(NOW.getTime() - 5 * 86_400_000).toISOString() });
    const greyComps = [listing({ price: 750, retailer: GREY }), listing({ price: 760, retailer: GREY }), listing({ price: 740, retailer: GREY })];
    const a = scoreListing(fresh, { currentListings: [...greyComps, fresh], history: [], now: NOW });
    const b = scoreListing(stale, { currentListings: [...greyComps, stale], history: [], now: NOW });
    expect(a.score!).toBeGreaterThan(b.score!);
  });

  it("classification thresholds", () => {
    expect(classify(90)).toBe("exceptional");
    expect(classify(75)).toBe("strong");
    expect(classify(60)).toBe("fair");
    expect(classify(50)).toBe("average");
    expect(classify(20)).toBe("above_market");
  });
});
