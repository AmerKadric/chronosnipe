// Database row -> domain object mappers.

import type { Brand, Listing, MatchReview, PricePoint, ProviderInfo, Retailer, SyncLog, Watch, WatchSpecs } from "@/lib/domain/types";

export type Row = Record<string, unknown>;

const num = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));
const str = (v: unknown): string | null => (v === null || v === undefined ? null : String(v));
const arr = <T = string>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);
const joinedKey = (v: unknown): string | null => {
  if (!v) return null;
  if (Array.isArray(v)) return str((v[0] as Row | undefined)?.key);
  return str((v as Row).key);
};

/** Listings unchecked for longer than this are shown as stale regardless of stored freshness. */
export const STALE_AFTER_HOURS = 24;

export function mapBrand(r: Row): Brand {
  return { id: String(r.id), slug: String(r.slug), name: String(r.name), aliases: arr(r.aliases), country: str(r.country), websiteUrl: str(r.website_url) };
}

export function mapSpecs(r: Row | null | undefined): WatchSpecs | null {
  if (!r) return null;
  return {
    caliber: str(r.caliber),
    movementNotes: str(r.movement_notes),
    powerReserveHours: num(r.power_reserve_hours),
    accuracySpec: str(r.accuracy_spec),
    frequencyVph: num(r.frequency_vph),
    jewels: num(r.jewels),
    caseThicknessMm: num(r.case_thickness_mm),
    lugToLugMm: num(r.lug_to_lug_mm),
    lugWidthMm: num(r.lug_width_mm),
    crystal: str(r.crystal),
    waterResistanceM: num(r.water_resistance_m),
    braceletDetails: str(r.bracelet_details),
    clasp: str(r.clasp),
    complications: arr(r.complications),
    manufacturerWarrantyYears: num(r.manufacturer_warranty_years),
    sourceUrl: str(r.source_url),
  };
}

export function mapWatch(r: Row): Watch {
  const brand = (Array.isArray(r.brands) ? r.brands[0] : r.brands) as Row | undefined;
  const specs = (Array.isArray(r.watch_specifications) ? r.watch_specifications[0] : r.watch_specifications) as Row | undefined;
  return {
    id: String(r.id),
    slug: String(r.slug),
    brandId: String(r.brand_id),
    brandName: str(brand?.name) ?? "",
    brandSlug: str(brand?.slug) ?? "",
    collection: String(r.collection),
    model: String(r.model),
    reference: String(r.reference),
    referenceNormalized: String(r.reference_normalized),
    variant: str(r.variant),
    dialColor: str(r.dial_color),
    caseMaterial: str(r.case_material),
    braceletMaterial: str(r.bracelet_material),
    movementType: (str(r.movement_type) as Watch["movementType"]) ?? null,
    caseDiameterMm: num(r.case_diameter_mm),
    officialMsrp: num(r.official_msrp),
    msrpCurrency: str(r.msrp_currency) ?? "USD",
    msrpVerifiedAt: str(r.msrp_verified_at),
    verificationStatus: (str(r.verification_status) as Watch["verificationStatus"]) ?? "unverified",
    verificationSource: str(r.verification_source),
    imageUrl: str(r.image_url),
    imageCredit: str(r.image_credit),
    specs: mapSpecs(specs),
  };
}

export function mapRetailer(r: Row): Retailer {
  return {
    id: String(r.id),
    slug: String(r.slug),
    name: String(r.name),
    websiteUrl: str(r.website_url),
    sellerType: r.seller_type as Retailer["sellerType"],
    reliabilityScore: Number(r.reliability_score ?? 0.5),
    authorizedBrandIds: arr(r.authorized_brands),
    shipsTo: arr(r.ships_to),
    defaultShipping: num(r.default_shipping),
    collectsSalesTax: (r.collects_sales_tax as boolean | null) ?? null,
    returnPolicyDays: num(r.return_policy_days),
    affiliateProgram: str(r.affiliate_program),
    providerKey: joinedKey(r.data_providers),
    isActive: Boolean(r.is_active),
  };
}

export function mapListing(r: Row, now: Date = new Date()): Listing {
  const lastChecked = String(r.last_checked_at);
  const ageH = (now.getTime() - new Date(lastChecked).getTime()) / 3_600_000;
  const stored = r.freshness as Listing["freshness"];
  return {
    id: String(r.id),
    watchId: str(r.watch_id),
    retailerId: String(r.retailer_id),
    providerKey: joinedKey(r.data_providers),
    externalId: String(r.external_id),
    title: String(r.title),
    url: String(r.url),
    affiliateUrl: str(r.affiliate_url),
    price: Number(r.price),
    currency: String(r.currency),
    shippingCost: num(r.shipping_cost),
    condition: r.condition as Listing["condition"],
    warranty: r.warranty as Listing["warranty"],
    warrantyMonths: num(r.warranty_months),
    availability: r.availability as Listing["availability"],
    freshness: stored !== "unavailable" && ageH > STALE_AFTER_HOURS ? "stale" : stored,
    rawReference: str(r.raw_reference),
    matchConfidence: num(r.match_confidence),
    auctionEndsAt: str(r.auction_ends_at),
    firstSeenAt: String(r.first_seen_at),
    lastCheckedAt: lastChecked,
    lastChangedAt: String(r.last_changed_at),
  };
}

export function mapPricePoint(r: Row): PricePoint {
  return {
    listingId: String(r.listing_id),
    watchId: String(r.watch_id),
    price: Number(r.price),
    currency: String(r.currency),
    availability: r.availability as PricePoint["availability"],
    condition: r.condition as PricePoint["condition"],
    sellerType: r.seller_type as PricePoint["sellerType"],
    observedAt: String(r.observed_at),
    source: String(r.source),
  };
}

export function mapProvider(r: Row): ProviderInfo {
  return {
    key: String(r.key),
    name: String(r.name),
    kind: r.kind as ProviderInfo["kind"],
    status: r.status as ProviderInfo["status"],
    enabled: Boolean(r.enabled),
    syncIntervalMinutes: Number(r.sync_interval_minutes),
    rateLimitPerMinute: Number(r.rate_limit_per_minute),
    termsUrl: str(r.terms_url),
    notes: str(r.notes),
    lastSuccessAt: str(r.last_success_at),
    lastFailureAt: str(r.last_failure_at),
    consecutiveFailures: Number(r.consecutive_failures ?? 0),
  };
}

export function mapSyncLog(r: Row): SyncLog {
  return {
    id: String(r.id),
    providerKey: joinedKey(r.data_providers) ?? "unknown",
    status: r.status as SyncLog["status"],
    trigger: r.trigger as SyncLog["trigger"],
    startedAt: String(r.started_at),
    finishedAt: str(r.finished_at),
    listingsSeen: Number(r.listings_seen),
    listingsCreated: Number(r.listings_created),
    listingsUpdated: Number(r.listings_updated),
    priceChanges: Number(r.price_changes),
    wentOutOfStock: Number(r.went_out_of_stock),
    cameBackInStock: Number(r.came_back_in_stock),
    excluded: Number(r.excluded),
    queuedForReview: Number(r.queued_for_review),
    errorCount: Number(r.error_count),
    errorSummary: str(r.error_summary),
  };
}

export function mapReview(r: Row): MatchReview {
  return {
    id: String(r.id),
    listingId: str(r.listing_id),
    providerKey: joinedKey(r.data_providers),
    rawTitle: String(r.raw_title),
    rawReference: str(r.raw_reference),
    candidateWatchId: str(r.candidate_watch_id),
    confidence: num(r.confidence),
    reasons: arr(r.reasons),
    status: r.status as MatchReview["status"],
    createdAt: String(r.created_at),
  };
}
