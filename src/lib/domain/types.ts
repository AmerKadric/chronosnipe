// Domain types shared by the UI, the ingestion pipeline and both data
// repositories (Supabase and demo). Field names mirror the database columns in
// camelCase.

export const MOVEMENT_TYPES = ["automatic", "manual", "quartz", "solar", "spring_drive", "mechaquartz", "kinetic"] as const;
export type MovementType = (typeof MOVEMENT_TYPES)[number];

export const CONDITIONS = ["new", "unworn", "pre_owned_excellent", "pre_owned_good", "pre_owned_fair", "unknown"] as const;
export type ListingCondition = (typeof CONDITIONS)[number];

export const SELLER_TYPES = ["authorized_dealer", "brand_boutique", "grey_market", "pre_owned_dealer", "private_seller", "marketplace"] as const;
export type SellerType = (typeof SELLER_TYPES)[number];

export const WARRANTY_TYPES = ["manufacturer", "dealer", "none", "unknown"] as const;
export type WarrantyType = (typeof WARRANTY_TYPES)[number];

export const AVAILABILITY = ["in_stock", "limited", "preorder", "out_of_stock", "unknown"] as const;
export type Availability = (typeof AVAILABILITY)[number];

export const FRESHNESS = ["live", "cached", "stale", "unavailable", "demo"] as const;
export type DataFreshness = (typeof FRESHNESS)[number];

export const ALERT_KINDS = ["below_target", "percent_drop", "new_low", "back_in_stock", "new_listing", "preferred_retailer_deal"] as const;
export type AlertKind = (typeof ALERT_KINDS)[number];

export type VerificationStatus = "verified" | "unverified" | "disputed";

export interface Brand {
  id: string;
  slug: string;
  name: string;
  aliases: string[];
  country: string | null;
  websiteUrl: string | null;
}

export interface WatchSpecs {
  caliber: string | null;
  movementNotes: string | null;
  powerReserveHours: number | null;
  accuracySpec: string | null;
  frequencyVph: number | null;
  jewels: number | null;
  caseThicknessMm: number | null;
  lugToLugMm: number | null;
  lugWidthMm: number | null;
  crystal: string | null;
  waterResistanceM: number | null;
  braceletDetails: string | null;
  clasp: string | null;
  complications: string[];
  manufacturerWarrantyYears: number | null;
  sourceUrl: string | null;
}

export interface Watch {
  id: string;
  slug: string;
  brandId: string;
  brandName: string;
  brandSlug: string;
  collection: string;
  model: string;
  reference: string;
  referenceNormalized: string;
  variant: string | null;
  dialColor: string | null;
  caseMaterial: string | null;
  braceletMaterial: string | null;
  movementType: MovementType | null;
  caseDiameterMm: number | null;
  officialMsrp: number | null;
  msrpCurrency: string;
  msrpVerifiedAt: string | null;
  verificationStatus: VerificationStatus;
  verificationSource: string | null;
  imageUrl: string | null;
  imageCredit: string | null;
  specs: WatchSpecs | null;
}

export interface Retailer {
  id: string;
  slug: string;
  name: string;
  websiteUrl: string | null;
  sellerType: SellerType;
  reliabilityScore: number;
  authorizedBrandIds: string[];
  shipsTo: string[];
  defaultShipping: number | null;
  collectsSalesTax: boolean | null;
  returnPolicyDays: number | null;
  affiliateProgram: string | null;
  providerKey: string | null;
  isActive: boolean;
}

export interface Listing {
  id: string;
  watchId: string | null;
  retailerId: string;
  providerKey: string | null;
  externalId: string;
  title: string;
  url: string;
  affiliateUrl: string | null;
  price: number;
  currency: string;
  shippingCost: number | null;
  condition: ListingCondition;
  warranty: WarrantyType;
  warrantyMonths: number | null;
  availability: Availability;
  freshness: DataFreshness;
  rawReference: string | null;
  matchConfidence: number | null;
  auctionEndsAt: string | null;
  firstSeenAt: string;
  lastCheckedAt: string;
  lastChangedAt: string;
}

export interface PricePoint {
  listingId: string;
  watchId: string;
  price: number;
  currency: string;
  availability: Availability;
  condition: ListingCondition;
  sellerType: SellerType;
  observedAt: string;
  source: string;
}

export interface ProviderInfo {
  key: string;
  name: string;
  kind: "api" | "affiliate_feed" | "manual" | "csv" | "planned";
  status: "healthy" | "degraded" | "failing" | "disabled" | "unconfigured";
  enabled: boolean;
  syncIntervalMinutes: number;
  rateLimitPerMinute: number;
  termsUrl: string | null;
  notes: string | null;
  lastSuccessAt: string | null;
  lastFailureAt: string | null;
  consecutiveFailures: number;
}

export interface SyncLog {
  id: string;
  providerKey: string;
  status: "running" | "succeeded" | "partial" | "failed" | "skipped";
  trigger: "schedule" | "manual" | "import";
  startedAt: string;
  finishedAt: string | null;
  listingsSeen: number;
  listingsCreated: number;
  listingsUpdated: number;
  priceChanges: number;
  wentOutOfStock: number;
  cameBackInStock: number;
  excluded: number;
  queuedForReview: number;
  errorCount: number;
  errorSummary: string | null;
}

export interface MatchReview {
  id: string;
  listingId: string | null;
  providerKey: string | null;
  rawTitle: string;
  rawReference: string | null;
  candidateWatchId: string | null;
  confidence: number | null;
  reasons: string[];
  status: "pending" | "approved" | "rejected";
  createdAt: string;
}

/** Listing joined with its retailer: the unit the UI and deal scoring work with. */
export interface ListingWithRetailer extends Listing {
  retailer: Retailer;
}

export interface MarketSummary {
  watchId: string;
  activeListings: number;
  lowestPrice: number | null;
  medianPrice: number | null;
  observedLow: number | null;
  observedLowAt: string | null;
  lastCheckedAt: string | null;
  change30dPct: number | null;
}
