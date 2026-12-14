import { describe, expect, it } from "vitest";
import { canonicalUrl, detectBrand, exclusionReason, findDuplicateGroups, matchListing } from "@/lib/matching/matcher";
import { classifyCondition, compactReference, extractDialColors, extractSizesMm, normalizeReference } from "@/lib/matching/normalize";
import { brands, catalog } from "./fixtures";

describe("reference normalization", () => {
  it("compacts punctuation and case", () => {
    expect(compactReference("t137.407.11.041.00")).toBe("T1374071104100");
    expect(normalizeReference("T137 407 11 041 00", "tissot")).toBe(normalizeReference("T137.407.11.041.00", "tissot"));
  });
  it("strips Seiko market suffixes but keeps the base reference", () => {
    expect(normalizeReference("SRPB41J1", "seiko")).toBe("SRPB41");
    expect(normalizeReference("SRPB41K1", "seiko")).toBe("SRPB41");
    expect(normalizeReference("SRPB43J1", "seiko")).toBe("SRPB43");
  });
  it("strips Orient packaging suffixes", () => {
    expect(normalizeReference("RA-AA0003R19B", "orient")).toBe("RAAA0003R");
    expect(normalizeReference("RA-AA0003R", "orient")).toBe("RAAA0003R");
  });
  it("does not apply brand rules to other brands", () => {
    expect(normalizeReference("SRPB41J1", "tissot")).toBe("SRPB41J1");
  });
});

describe("brand detection", () => {
  it("prefers the longest alias (Grand Seiko over Seiko)", () => {
    expect(detectBrand({ title: "Grand Seiko SBGA211 Snowflake" }, brands)).toBe("grand-seiko");
    expect(detectBrand({ title: "Seiko Presage SRPB41" }, brands)).toBe("seiko");
  });
  it("uses aliases", () => {
    expect(detectBrand({ title: "Tag Heuer Carrera" }, brands)).toBe("tag-heuer");
  });
});

describe("exclusions", () => {
  it.each([
    ["22mm leather strap for Tissot PRX", "Strap or bracelet only"],
    ["Tissot PRX box only, no watch", "Box or papers only"],
    ["Seiko SRPB41 for parts not working", "Parts or non-working"],
    ["Replacement bracelet compatible with Tissot PRX 40", "Accessory or replacement part"],
    ["Tissot PRX homage automatic", "Counterfeit or homage"],
    ["Watch winder for 4 watches", "Watch accessory"],
    ["Tissot PRX end links", "Watch part"],
  ])("excludes %s", (title, reason) => {
    expect(exclusionReason(title)).toBe(reason);
  });
  it("keeps complete watches sold on a bracelet", () => {
    expect(exclusionReason("Tissot PRX Powermatic 80 T137.407.11.041.00 on steel bracelet, full set")).toBeNull();
    expect(exclusionReason("Seiko SRPB41 recently serviced, no repair needed")).toBeNull();
  });
});

describe("matchListing", () => {
  it("matches by reference with high confidence", () => {
    const r = matchListing({ title: "Tissot PRX Powermatic 80 T137.407.11.041.00 Blue 40mm" }, catalog, brands);
    expect(r.decision).toBe("matched");
    expect(r.watchId).toBe("prx-p80-blue");
    expect(r.confidence).toBeGreaterThanOrEqual(0.85);
  });
  it("matches compact references and structured fields", () => {
    const r = matchListing({ title: "Tissot PRX", reference: "T1374071104100" }, catalog, brands);
    expect(r.watchId).toBe("prx-p80-blue");
    expect(r.decision).toBe("matched");
  });
  it("matches Seiko references with regional suffixes", () => {
    const r = matchListing({ title: "Seiko Presage Cocktail Time SRPB41J1 Blue Moon" }, catalog, brands);
    expect(r.watchId).toBe("srpb41");
  });
  it("never merges dial variants: different reference -> different watch", () => {
    const green = matchListing({ title: "Tissot PRX Powermatic 80 T137.407.11.091.00 green" }, catalog, brands);
    expect(green.watchId).toBe("prx-p80-green");
  });
  it("sends dial-colour conflicts to review instead of auto-matching", () => {
    const r = matchListing({ title: "Tissot PRX Powermatic 80 T137.407.11.041.00 green dial" }, catalog, brands);
    expect(r.decision).toBe("review");
    expect(r.reasons.join(" ")).toMatch(/Dial colour conflict/);
  });
  it("flags size and movement conflicts", () => {
    const r = matchListing({ title: "Tissot PRX T137.407.11.041.00 35mm quartz" }, catalog, brands);
    expect(r.decision).not.toBe("matched");
    expect(r.reasons.join(" ")).toMatch(/Size conflict/);
    expect(r.reasons.join(" ")).toMatch(/Movement conflict/);
  });
  it("never auto-matches on model name alone", () => {
    const r = matchListing({ title: "Tissot PRX Powermatic 80 40mm automatic" }, catalog, brands);
    expect(r.decision).not.toBe("matched");
    expect(r.confidence).toBeLessThan(0.85);
  });
  it("does not match a Seiko reference to Grand Seiko", () => {
    const r = matchListing({ title: "Grand Seiko SRPB41" }, catalog, brands);
    expect(r.watchId).not.toBe("srpb41");
  });
  it("excludes accessories before matching", () => {
    const r = matchListing({ title: "Strap only for Tissot PRX T137.407.11.041.00" }, catalog, brands);
    expect(r.decision).toBe("excluded");
    expect(r.watchId).toBeNull();
  });
  it("returns unmatched for unknown references", () => {
    expect(matchListing({ title: "Omega Speedmaster 310.30.42.50.01.001" }, catalog, brands).decision).toBe("unmatched");
  });
});

describe("text extraction", () => {
  it("extracts sizes, colours and conditions", () => {
    expect(extractSizesMm("PRX 40mm and 35 mm")).toEqual([40, 35]);
    expect(extractDialColors("Blue dial, black bezel")).toEqual(expect.arrayContaining(["Blue", "Black"]));
    expect(classifyCondition("Pre-owned, excellent condition")).toBe("pre_owned_excellent");
    expect(classifyCondition("Brand new in box")).toBe("new");
    expect(classifyCondition("Unworn with stickers")).toBe("unworn");
    expect(classifyCondition("Tissot PRX")).toBe("unknown");
  });
});

describe("duplicates", () => {
  it("canonicalizes tracking parameters", () => {
    expect(canonicalUrl("https://www.ebay.com/itm/123?mkevt=1&utm_source=x#top")).toBe("https://ebay.com/itm/123");
  });
  it("groups the same URL and the same offer", () => {
    const groups = findDuplicateGroups([
      { id: "a", retailerId: "r", url: "https://shop.com/p/1?utm_source=feed", watchId: "w", price: 500, title: "Tissot PRX" },
      { id: "b", retailerId: "r", url: "https://www.shop.com/p/1", watchId: "w", price: 505, title: "Tissot PRX" },
      { id: "c", retailerId: "r2", url: "https://other.com/x", watchId: "w", price: 500, title: "Tissot PRX" },
      { id: "d", retailerId: "r2", url: "https://other.com/y", watchId: "w", price: 500, title: "Tissot PRX" },
    ]);
    expect(groups).toEqual(expect.arrayContaining([["a", "b"], ["c", "d"]]));
  });
});
