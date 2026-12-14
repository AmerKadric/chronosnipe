import type { ListingWithRetailer, PricePoint, Retailer } from "@/lib/domain/types";
import type { MatchableWatch } from "@/lib/matching/matcher";
import type { CatalogEntry } from "@/lib/ingestion/sync";
import { BRANDS } from "@/lib/data/catalog";

export const NOW = new Date("2026-12-14T12:00:00Z");

export const brands = BRANDS.map((b) => ({ slug: b.slug, name: b.name, aliases: b.aliases }));

const w = (o: Partial<MatchableWatch> & Pick<MatchableWatch, "id" | "brandSlug" | "reference" | "model">): CatalogEntry => {
  const brand = BRANDS.find((b) => b.slug === o.brandSlug)!;
  return {
    brandName: brand.name,
    brandAliases: brand.aliases,
    collection: o.model.split(" ")[0],
    dialColor: null,
    caseDiameterMm: null,
    movementType: null,
    ...o,
  };
};

export const catalog: CatalogEntry[] = [
  w({ id: "prx-p80-blue", brandSlug: "tissot", reference: "T137.407.11.041.00", model: "PRX Powermatic 80 40mm", collection: "PRX", dialColor: "Blue", caseDiameterMm: 40, movementType: "automatic" }),
  w({ id: "prx-p80-green", brandSlug: "tissot", reference: "T137.407.11.091.00", model: "PRX Powermatic 80 40mm", collection: "PRX", dialColor: "Green", caseDiameterMm: 40, movementType: "automatic" }),
  w({ id: "prx-quartz-blue", brandSlug: "tissot", reference: "T137.410.11.041.00", model: "PRX 40mm Quartz", collection: "PRX", dialColor: "Blue", caseDiameterMm: 40, movementType: "quartz" }),
  w({ id: "srpb41", brandSlug: "seiko", reference: "SRPB41", model: "Presage Cocktail Time", collection: "Presage", dialColor: "Blue", caseDiameterMm: 40.5, movementType: "automatic" }),
  w({ id: "kamasu-red", brandSlug: "orient", reference: "RA-AA0003R", model: "Kamasu", collection: "Kamasu", dialColor: "Red", caseDiameterMm: 41.8, movementType: "automatic" }),
  w({ id: "gs-sbga211", brandSlug: "grand-seiko", reference: "SBGA211", model: "Snowflake", collection: "Heritage", dialColor: "White", caseDiameterMm: 41, movementType: "spring_drive" }),
];

export function retailer(o: Partial<Retailer> & Pick<Retailer, "id" | "sellerType">): Retailer {
  return {
    slug: o.id,
    name: o.id,
    websiteUrl: null,
    reliabilityScore: 0.8,
    authorizedBrandIds: [],
    shipsTo: ["US"],
    defaultShipping: 0,
    collectsSalesTax: true,
    returnPolicyDays: 30,
    affiliateProgram: null,
    providerKey: null,
    isActive: true,
    ...o,
  };
}

export const AD = retailer({ id: "ad", sellerType: "authorized_dealer", reliabilityScore: 0.95 });
export const GREY = retailer({ id: "grey", sellerType: "grey_market", reliabilityScore: 0.8 });
export const USED = retailer({ id: "used", sellerType: "pre_owned_dealer", reliabilityScore: 0.85, defaultShipping: 25, collectsSalesTax: false });

let n = 0;
export function listing(o: Partial<ListingWithRetailer> & { price: number; retailer: Retailer }): ListingWithRetailer {
  n++;
  return {
    id: `l${n}`,
    watchId: "prx-p80-blue",
    retailerId: o.retailer.id,
    providerKey: "test",
    externalId: `x${n}`,
    title: "Tissot PRX",
    url: "https://example.com/x",
    affiliateUrl: null,
    currency: "USD",
    shippingCost: null,
    condition: "new",
    warranty: "manufacturer",
    warrantyMonths: null,
    availability: "in_stock",
    freshness: "live",
    rawReference: null,
    matchConfidence: 1,
    auctionEndsAt: null,
    firstSeenAt: NOW.toISOString(),
    lastCheckedAt: NOW.toISOString(),
    lastChangedAt: NOW.toISOString(),
    ...o,
  };
}

export function point(o: Partial<PricePoint> & { price: number; daysAgo: number }): PricePoint {
  const { daysAgo, ...rest } = o;
  return {
    listingId: "hist",
    watchId: "prx-p80-blue",
    currency: "USD",
    availability: "in_stock",
    condition: "new",
    sellerType: "authorized_dealer",
    observedAt: new Date(NOW.getTime() - daysAgo * 86_400_000).toISOString(),
    source: "test",
    ...rest,
  };
}
