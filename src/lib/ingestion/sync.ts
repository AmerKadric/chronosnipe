// Ingestion pipeline: provider results -> matching -> listings + price history.
//
// Storage is abstracted behind IngestionStore so the same pipeline runs against
// Supabase in production and an in-memory store in tests.

import type { ListingChange } from "@/lib/alerts/evaluate";
import type { Availability, ListingCondition, SellerType, WarrantyType } from "@/lib/domain/types";
import { matchListing, type MatchableWatch } from "@/lib/matching/matcher";
import { classifyCondition } from "@/lib/matching/normalize";
import { isSafeUrl } from "@/lib/security/url";
import type { ListingProvider, ProviderListing } from "@/lib/providers/types";

export interface StoredListing {
  id: string;
  watchId: string | null;
  retailerId: string;
  externalId: string;
  price: number;
  availability: Availability;
  isExcluded: boolean;
}

export interface NewListing {
  watchId: string | null;
  retailerId: string;
  providerKey: string;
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
  rawReference: string | null;
  matchConfidence: number | null;
  isExcluded: boolean;
  exclusionReason: string | null;
  auctionEndsAt: string | null;
  checkedAt: string;
}

export interface HistoryRow {
  listingId: string;
  watchId: string | null;
  price: number;
  currency: string;
  availability: Availability;
  condition: ListingCondition;
  sellerType: SellerType;
  observedAt: string;
  source: string;
}

export interface SyncStats {
  listingsSeen: number;
  listingsCreated: number;
  listingsUpdated: number;
  priceChanges: number;
  wentOutOfStock: number;
  cameBackInStock: number;
  excluded: number;
  queuedForReview: number;
  errorCount: number;
  errors: string[];
}

export interface IngestionStore {
  getRetailer(slug: string): Promise<{ id: string; sellerType: SellerType } | null>;
  findListing(retailerId: string, externalId: string): Promise<StoredListing | null>;
  listingsForWatch(providerKey: string, watchId: string): Promise<Array<StoredListing & { sellerType: SellerType; condition: ListingCondition; currency: string }>>;
  insertListing(listing: NewListing): Promise<string>;
  updateListing(id: string, patch: Partial<NewListing> & { changed: boolean }): Promise<void>;
  insertHistory(rows: HistoryRow[]): Promise<void>;
  queueReview(row: { listingId: string | null; providerKey: string; rawTitle: string; rawReference: string | null; candidateWatchId: string | null; confidence: number; reasons: string[]; payload: unknown }): Promise<void>;
  startSyncLog(providerKey: string, trigger: "schedule" | "manual" | "import", userId?: string | null): Promise<string>;
  finishSyncLog(id: string, status: "succeeded" | "partial" | "failed" | "skipped", stats: SyncStats): Promise<void>;
  recordProviderOutcome(providerKey: string, ok: boolean, error?: string): Promise<void>;
}

export interface CatalogEntry extends MatchableWatch {
  brandName: string;
}

export function emptyStats(): SyncStats {
  return { listingsSeen: 0, listingsCreated: 0, listingsUpdated: 0, priceChanges: 0, wentOutOfStock: 0, cameBackInStock: 0, excluded: 0, queuedForReview: 0, errorCount: 0, errors: [] };
}

export interface IngestResult {
  stats: SyncStats;
  changes: ListingChange[];
}

/**
 * Ingest a batch of provider listings. `queriedWatchId`, when set, enables
 * delisting detection for providers that report complete result sets.
 */
export async function ingestListings(
  providerKey: string,
  items: ProviderListing[],
  ctx: {
    store: IngestionStore;
    catalog: CatalogEntry[];
    brands: Array<{ slug: string; name: string; aliases: string[] }>;
    now: Date;
    stats: SyncStats;
    queriedWatchId?: string;
    reportsDelistings?: boolean;
  },
): Promise<ListingChange[]> {
  const { store, stats } = ctx;
  const nowIso = ctx.now.toISOString();
  const changes: ListingChange[] = [];
  const history: HistoryRow[] = [];
  const seen = new Set<string>();
  const retailerCache = new Map<string, { id: string; sellerType: SellerType } | null>();

  for (const item of items) {
    stats.listingsSeen++;
    if (!isSafeUrl(item.url)) {
      stats.errorCount++;
      stats.errors.push(`Rejected unsafe URL for ${item.externalId}`);
      continue;
    }
    if (!retailerCache.has(item.retailerSlug)) retailerCache.set(item.retailerSlug, await store.getRetailer(item.retailerSlug));
    const retailer = retailerCache.get(item.retailerSlug);
    if (!retailer) {
      stats.errorCount++;
      stats.errors.push(`Unknown retailer "${item.retailerSlug}"`);
      continue;
    }
    const dedupe = `${retailer.id}:${item.externalId}`;
    if (seen.has(dedupe)) continue; // duplicate within the same batch
    seen.add(dedupe);

    const match = matchListing({ title: item.title, brand: item.brand, reference: item.reference, details: item.details }, ctx.catalog, ctx.brands);
    const existing = await store.findListing(retailer.id, item.externalId);
    const condition = item.condition ?? classifyCondition(`${item.conditionText ?? ""} ${item.title}`);
    const sellerType = item.sellerType ?? retailer.sellerType;

    if (match.decision === "excluded") {
      stats.excluded++;
      if (existing && !existing.isExcluded) {
        await store.updateListing(existing.id, { isExcluded: true, exclusionReason: match.exclusionReason ?? "Excluded", checkedAt: nowIso, changed: true });
      }
      continue;
    }
    if (match.decision === "unmatched") continue;

    const watchId = match.decision === "matched" ? match.watchId : null;
    const record: NewListing = {
      watchId,
      retailerId: retailer.id,
      providerKey,
      externalId: item.externalId,
      title: item.title.slice(0, 300),
      url: item.url,
      affiliateUrl: item.affiliateUrl && isSafeUrl(item.affiliateUrl) ? item.affiliateUrl : null,
      price: item.price,
      currency: item.currency,
      shippingCost: item.shippingCost ?? null,
      condition,
      warranty: item.warranty ?? "unknown",
      warrantyMonths: item.warrantyMonths ?? null,
      availability: item.availability,
      rawReference: match.extractedReference ?? item.reference ?? null,
      matchConfidence: match.confidence,
      isExcluded: false,
      exclusionReason: null,
      auctionEndsAt: item.auctionEndsAt ?? null,
      checkedAt: nowIso,
    };

    let listingId: string;
    if (!existing) {
      listingId = await store.insertListing(record);
      stats.listingsCreated++;
      if (watchId) {
        changes.push({ type: "new_listing", listingId, at: nowIso });
        history.push({ listingId, watchId, price: item.price, currency: item.currency, availability: item.availability, condition, sellerType, observedAt: nowIso, source: providerKey });
      }
    } else {
      listingId = existing.id;
      const previousPrice = existing.price; // capture before the store mutates/replaces the row
      const priceChanged = Math.abs(previousPrice - item.price) >= 0.01;
      const wasOut = existing.availability === "out_of_stock";
      const isOut = item.availability === "out_of_stock";
      const changed = priceChanged || wasOut !== isOut || existing.watchId !== watchId;
      // Never downgrade a manually approved match to "unmatched" on a later sync.
      const patch = { ...record, watchId: existing.watchId ?? watchId };
      await store.updateListing(existing.id, { ...patch, changed });
      stats.listingsUpdated++;
      const effectiveWatchId = patch.watchId;
      if (effectiveWatchId) {
        if (priceChanged) {
          stats.priceChanges++;
          changes.push({ type: "price_change", listingId, at: nowIso, from: previousPrice, to: item.price });
        }
        if (wasOut && !isOut) {
          stats.cameBackInStock++;
          changes.push({ type: "back_in_stock", listingId, at: nowIso });
        }
        if (!wasOut && isOut) {
          stats.wentOutOfStock++;
          changes.push({ type: "out_of_stock", listingId, at: nowIso });
        }
        if (changed) history.push({ listingId, watchId: effectiveWatchId, price: item.price, currency: item.currency, availability: item.availability, condition, sellerType, observedAt: nowIso, source: providerKey });
      }
    }

    if (match.decision === "review" && !existing?.watchId) {
      stats.queuedForReview++;
      await store.queueReview({
        listingId,
        providerKey,
        rawTitle: item.title,
        rawReference: item.reference ?? null,
        candidateWatchId: match.watchId,
        confidence: match.confidence,
        reasons: match.reasons,
        payload: item,
      });
    }
  }

  // Listings this provider no longer returns for the queried watch have ended.
  if (ctx.reportsDelistings && ctx.queriedWatchId) {
    const known = await store.listingsForWatch(providerKey, ctx.queriedWatchId);
    for (const l of known) {
      if (seen.has(`${l.retailerId}:${l.externalId}`) || l.availability === "out_of_stock" || l.isExcluded) continue;
      await store.updateListing(l.id, { availability: "out_of_stock", checkedAt: nowIso, changed: true });
      stats.wentOutOfStock++;
      changes.push({ type: "out_of_stock", listingId: l.id, at: nowIso });
      history.push({ listingId: l.id, watchId: l.watchId, price: l.price, currency: l.currency, availability: "out_of_stock", condition: l.condition, sellerType: l.sellerType, observedAt: nowIso, source: providerKey });
    }
  }

  if (history.length) await store.insertHistory(history);
  return changes;
}

/** Run one provider across the catalog, with per-watch error isolation and a sync log. */
export async function runProviderSync(
  provider: ListingProvider,
  ctx: {
    store: IngestionStore;
    catalog: CatalogEntry[];
    brands: Array<{ slug: string; name: string; aliases: string[] }>;
    trigger?: "schedule" | "manual";
    userId?: string | null;
    now?: () => Date;
    /** Stop starting new queries after this many ms (serverless time budget). */
    budgetMs?: number;
  },
): Promise<IngestResult & { status: "succeeded" | "partial" | "failed" | "skipped" }> {
  const stats = emptyStats();
  const now = ctx.now ?? (() => new Date());
  const logId = await ctx.store.startSyncLog(provider.key, ctx.trigger ?? "schedule", ctx.userId);
  const reason = provider.unavailableReason();
  if (reason || !provider.search) {
    stats.errors.push(reason ?? "Provider has no search capability");
    await ctx.store.finishSyncLog(logId, "skipped", stats);
    return { stats, changes: [], status: "skipped" };
  }

  const started = Date.now();
  const changes: ListingChange[] = [];
  let attempted = 0;
  let failed = 0;
  for (const watch of ctx.catalog) {
    if (ctx.budgetMs && Date.now() - started > ctx.budgetMs) {
      stats.errors.push(`Time budget reached after ${attempted} of ${ctx.catalog.length} watches`);
      break;
    }
    attempted++;
    try {
      const items = await provider.search({ brandName: watch.brandName, reference: watch.reference, model: watch.model });
      changes.push(
        ...(await ingestListings(provider.key, items, {
          store: ctx.store,
          catalog: ctx.catalog,
          brands: ctx.brands,
          now: now(),
          stats,
          queriedWatchId: watch.id,
          reportsDelistings: provider.reportsDelistings,
        })),
      );
    } catch (e) {
      failed++;
      stats.errorCount++;
      stats.errors.push(`${watch.reference}: ${(e as Error).message}`);
      // An auth or config failure will fail every query; stop early.
      if (e instanceof Error && "kind" in e && ((e as { kind: string }).kind === "auth" || (e as { kind: string }).kind === "config")) break;
    }
  }

  const status = failed === 0 && attempted === ctx.catalog.length ? "succeeded" : failed >= attempted ? "failed" : "partial";
  await ctx.store.finishSyncLog(logId, status, stats);
  await ctx.store.recordProviderOutcome(provider.key, status !== "failed", status === "failed" ? stats.errors[0] : undefined);
  return { stats, changes, status };
}

/** Provider health from consecutive failures, for the admin dashboard. */
export function healthFromFailures(consecutiveFailures: number, enabled: boolean, configured: boolean): "healthy" | "degraded" | "failing" | "disabled" | "unconfigured" {
  if (!configured) return "unconfigured";
  if (!enabled) return "disabled";
  if (consecutiveFailures >= 3) return "failing";
  if (consecutiveFailures >= 1) return "degraded";
  return "healthy";
}
