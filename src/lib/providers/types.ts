import type { Availability, ListingCondition, SellerType, WarrantyType } from "@/lib/domain/types";

/** A listing as returned by a provider, before matching and normalization into the catalog. */
export interface ProviderListing {
  externalId: string;
  retailerSlug: string;
  title: string;
  url: string;
  affiliateUrl?: string | null;
  price: number;
  currency: string;
  shippingCost?: number | null;
  brand?: string | null;
  reference?: string | null;
  details?: string | null;
  condition?: ListingCondition;
  conditionText?: string | null;
  sellerType?: SellerType;
  warranty?: WarrantyType;
  warrantyMonths?: number | null;
  availability: Availability;
  auctionEndsAt?: string | null;
}

export interface ProviderQuery {
  brandName: string;
  reference: string;
  model: string;
  /** Upper bound to avoid pulling unrelated luxury items; optional. */
  maxPrice?: number;
}

export interface ProviderHealth {
  ok: boolean;
  latencyMs: number | null;
  message: string;
}

export type ProviderKind = "api" | "affiliate_feed" | "manual" | "csv" | "planned";

export interface ListingProvider {
  key: string;
  name: string;
  kind: ProviderKind;
  termsUrl: string | null;
  /** Requests per minute the adapter will make at most. */
  rateLimitPerMinute: number;
  /** Whether listings not returned for a query should be treated as ended. */
  reportsDelistings: boolean;
  /** Null when usable; otherwise why the provider cannot run (missing credentials, no API, etc.). */
  unavailableReason(): string | null;
  /** Search for listings of one catalog reference. Only called when available. */
  search?(query: ProviderQuery): Promise<ProviderListing[]>;
  healthCheck?(): Promise<ProviderHealth>;
}
