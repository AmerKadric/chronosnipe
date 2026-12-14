import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ListingCondition, SellerType } from "@/lib/domain/types";
import type { HistoryRow, IngestionStore, NewListing, StoredListing, SyncStats } from "./sync";

type Row = Record<string, unknown>;

/** IngestionStore backed by Supabase using the service-role client. */
export class SupabaseIngestionStore implements IngestionStore {
  private providerIds = new Map<string, string>();

  constructor(private readonly db: SupabaseClient) {}

  private async providerId(key: string): Promise<string> {
    const cached = this.providerIds.get(key);
    if (cached) return cached;
    const { data, error } = await this.db.from("data_providers").select("id").eq("key", key).single();
    if (error || !data) throw new Error(`Unknown provider "${key}". Add it to data_providers.`);
    this.providerIds.set(key, data.id as string);
    return data.id as string;
  }

  async getRetailer(slug: string) {
    const { data } = await this.db.from("retailers").select("id, seller_type").eq("slug", slug).eq("is_active", true).maybeSingle();
    return data ? { id: data.id as string, sellerType: data.seller_type as SellerType } : null;
  }

  private toStored(r: Row): StoredListing {
    return {
      id: r.id as string,
      watchId: (r.watch_id as string) ?? null,
      retailerId: r.retailer_id as string,
      externalId: r.external_id as string,
      price: Number(r.price),
      availability: r.availability as StoredListing["availability"],
      isExcluded: Boolean(r.is_excluded),
    };
  }

  async findListing(retailerId: string, externalId: string) {
    const { data } = await this.db.from("listings").select("id, watch_id, retailer_id, external_id, price, availability, is_excluded").eq("retailer_id", retailerId).eq("external_id", externalId).maybeSingle();
    return data ? this.toStored(data) : null;
  }

  async listingsForWatch(providerKey: string, watchId: string) {
    const pid = await this.providerId(providerKey);
    const { data } = await this.db
      .from("listings")
      .select("id, watch_id, retailer_id, external_id, price, availability, is_excluded, condition, currency, retailers(seller_type)")
      .eq("provider_id", pid)
      .eq("watch_id", watchId);
    return ((data ?? []) as Row[]).map((r) => ({
      ...this.toStored(r),
      condition: r.condition as ListingCondition,
      currency: r.currency as string,
      sellerType: ((Array.isArray(r.retailers) ? r.retailers[0] : r.retailers) as Row | undefined)?.seller_type as SellerType,
    }));
  }

  private async toRow(l: Partial<NewListing>): Promise<Row> {
    const row: Row = {};
    const map: Record<string, string> = {
      watchId: "watch_id", retailerId: "retailer_id", externalId: "external_id", title: "title", url: "url", affiliateUrl: "affiliate_url",
      price: "price", currency: "currency", shippingCost: "shipping_cost", condition: "condition", warranty: "warranty", warrantyMonths: "warranty_months",
      availability: "availability", rawReference: "raw_reference", matchConfidence: "match_confidence", isExcluded: "is_excluded",
      exclusionReason: "exclusion_reason", auctionEndsAt: "auction_ends_at",
    };
    for (const [k, col] of Object.entries(map)) if (k in l) row[col] = (l as Row)[k];
    if (l.providerKey) row.provider_id = await this.providerId(l.providerKey);
    if (l.checkedAt) row.last_checked_at = l.checkedAt;
    return row;
  }

  async insertListing(l: NewListing) {
    const row = await this.toRow(l);
    row.freshness = "live";
    row.first_seen_at = l.checkedAt;
    row.last_changed_at = l.checkedAt;
    const { data, error } = await this.db.from("listings").insert(row).select("id").single();
    if (error) throw new Error(`insert listing: ${error.message}`);
    return data.id as string;
  }

  async updateListing(id: string, patch: Partial<NewListing> & { changed: boolean }) {
    const row = await this.toRow(patch);
    row.freshness = "live";
    if (patch.changed && patch.checkedAt) row.last_changed_at = patch.checkedAt;
    const { error } = await this.db.from("listings").update(row).eq("id", id);
    if (error) throw new Error(`update listing: ${error.message}`);
  }

  async insertHistory(rows: HistoryRow[]) {
    const { error } = await this.db.from("price_history").insert(
      rows.map((h) => ({ listing_id: h.listingId, watch_id: h.watchId, price: h.price, currency: h.currency, availability: h.availability, condition: h.condition, seller_type: h.sellerType, observed_at: h.observedAt, source: h.source })),
    );
    if (error) throw new Error(`insert history: ${error.message}`);
  }

  async queueReview(r: Parameters<IngestionStore["queueReview"]>[0]) {
    // One open review per listing.
    if (r.listingId) {
      const { data } = await this.db.from("product_match_reviews").select("id").eq("listing_id", r.listingId).eq("status", "pending").maybeSingle();
      if (data) return;
    }
    await this.db.from("product_match_reviews").insert({
      listing_id: r.listingId,
      provider_id: await this.providerId(r.providerKey),
      raw_title: r.rawTitle,
      raw_reference: r.rawReference,
      candidate_watch_id: r.candidateWatchId,
      confidence: r.confidence,
      reasons: r.reasons,
      raw_payload: r.payload as object,
    });
  }

  async startSyncLog(providerKey: string, trigger: "schedule" | "manual" | "import", userId?: string | null) {
    const { data, error } = await this.db
      .from("provider_sync_logs")
      .insert({ provider_id: await this.providerId(providerKey), trigger, triggered_by: userId ?? null })
      .select("id")
      .single();
    if (error) throw new Error(`start sync log: ${error.message}`);
    return data.id as string;
  }

  async finishSyncLog(id: string, status: "succeeded" | "partial" | "failed" | "skipped", s: SyncStats) {
    await this.db
      .from("provider_sync_logs")
      .update({
        status,
        finished_at: new Date().toISOString(),
        listings_seen: s.listingsSeen,
        listings_created: s.listingsCreated,
        listings_updated: s.listingsUpdated,
        price_changes: s.priceChanges,
        went_out_of_stock: s.wentOutOfStock,
        came_back_in_stock: s.cameBackInStock,
        excluded: s.excluded,
        queued_for_review: s.queuedForReview,
        error_count: s.errorCount,
        error_summary: s.errors.slice(0, 10).join("\n").slice(0, 4000) || null,
      })
      .eq("id", id);
  }

  async recordProviderOutcome(providerKey: string, ok: boolean) {
    const { data } = await this.db.from("data_providers").select("consecutive_failures").eq("key", providerKey).single();
    const failures = ok ? 0 : Number(data?.consecutive_failures ?? 0) + 1;
    await this.db
      .from("data_providers")
      .update(
        ok
          ? { consecutive_failures: 0, last_success_at: new Date().toISOString(), status: "healthy" }
          : { consecutive_failures: failures, last_failure_at: new Date().toISOString(), status: failures >= 3 ? "failing" : "degraded" },
      )
      .eq("key", providerKey);
  }
}
