import { describe, expect, it } from "vitest";
import { evaluateAlert, filterNewTriggers, isCoolingDown, type AlertRule } from "@/lib/alerts/evaluate";
import { AD, GREY, NOW, listing } from "./fixtures";

const rule = (o: Partial<AlertRule>): AlertRule => ({
  id: "a1",
  userId: "u1",
  watchId: "prx-p80-blue",
  kind: "below_target",
  targetPrice: null,
  percentDrop: null,
  baselinePrice: null,
  conditions: [],
  sellerTypes: [],
  retailerIds: [],
  cooldownHours: 24,
  isActive: true,
  lastTriggeredAt: null,
  ...o,
});

const l1 = listing({ id: "L1", price: 650, retailer: AD });
const l2 = listing({ id: "L2", price: 700, retailer: GREY });
const ctx = { watchName: "Tissot PRX", listings: [l1, l2], changes: [], previousObservedLow: 680, dealClasses: {}, preferredRetailerIds: [], now: NOW };

describe("alert evaluation", () => {
  it("fires below target on the cheapest qualifying listing", () => {
    const t = evaluateAlert(rule({ targetPrice: 690 }), ctx);
    expect(t).toHaveLength(1);
    expect(t[0].listingId).toBe("L1");
  });
  it("respects filters", () => {
    expect(evaluateAlert(rule({ targetPrice: 690, sellerTypes: ["grey_market"] }), ctx)).toHaveLength(0);
  });
  it("percent drop uses the baseline", () => {
    expect(evaluateAlert(rule({ kind: "percent_drop", percentDrop: 10, baselinePrice: 750 }), ctx)).toHaveLength(1);
    expect(evaluateAlert(rule({ kind: "percent_drop", percentDrop: 20, baselinePrice: 750 }), ctx)).toHaveLength(0);
  });
  it("new low needs prior history", () => {
    expect(evaluateAlert(rule({ kind: "new_low" }), ctx)).toHaveLength(1);
    expect(evaluateAlert(rule({ kind: "new_low" }), { ...ctx, previousObservedLow: null })).toHaveLength(0);
    expect(evaluateAlert(rule({ kind: "new_low" }), { ...ctx, previousObservedLow: 600 })).toHaveLength(0);
  });
  it("back in stock and new listing fire from change events", () => {
    const changes = [{ type: "back_in_stock" as const, listingId: "L2", at: NOW.toISOString() }];
    expect(evaluateAlert(rule({ kind: "back_in_stock" }), { ...ctx, changes })).toHaveLength(1);
    expect(evaluateAlert(rule({ kind: "new_listing" }), { ...ctx, changes })).toHaveLength(0);
  });
  it("preferred retailer deals need a strong classification", () => {
    const r = rule({ kind: "preferred_retailer_deal", retailerIds: [AD.id] });
    expect(evaluateAlert(r, { ...ctx, dealClasses: { L1: "fair" } })).toHaveLength(0);
    expect(evaluateAlert(r, { ...ctx, dealClasses: { L1: "strong" } })).toHaveLength(1);
  });
  it("inactive alerts never fire", () => {
    expect(evaluateAlert(rule({ targetPrice: 900, isActive: false }), ctx)).toHaveLength(0);
  });
});

describe("deduplication", () => {
  it("cooldown suppresses firing", () => {
    const recent = new Date(NOW.getTime() - 2 * 3_600_000).toISOString();
    expect(isCoolingDown({ lastTriggeredAt: recent, cooldownHours: 24 }, NOW)).toBe(true);
    expect(evaluateAlert(rule({ targetPrice: 690, lastTriggeredAt: recent }), ctx)).toHaveLength(0);
    const old = new Date(NOW.getTime() - 25 * 3_600_000).toISOString();
    expect(evaluateAlert(rule({ targetPrice: 690, lastTriggeredAt: old }), ctx)).toHaveLength(1);
  });
  it("the same listing at the same price yields the same key", () => {
    const a = evaluateAlert(rule({ targetPrice: 690 }), ctx)[0];
    const b = evaluateAlert(rule({ targetPrice: 690 }), { ...ctx, now: new Date(NOW.getTime() + 86_400_000 * 3) })[0];
    expect(a.dedupeKey).toBe(b.dedupeKey);
    expect(filterNewTriggers([b], new Set([a.dedupeKey]))).toHaveLength(0);
  });
  it("a further price drop produces a new key", () => {
    const a = evaluateAlert(rule({ targetPrice: 690 }), ctx)[0];
    const cheaper = listing({ id: "L1", price: 620, retailer: AD });
    const b = evaluateAlert(rule({ targetPrice: 690 }), { ...ctx, listings: [cheaper, l2] })[0];
    expect(b.dedupeKey).not.toBe(a.dedupeKey);
  });
  it("removes duplicates within a batch", () => {
    const t = evaluateAlert(rule({ targetPrice: 690 }), ctx)[0];
    expect(filterNewTriggers([t, { ...t }], new Set())).toHaveLength(1);
  });
});
