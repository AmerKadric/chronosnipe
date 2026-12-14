import "server-only";
// Scheduled jobs: provider sync -> alert evaluation -> email delivery.
// All run with the service-role client after the caller is authorized
// (CRON_SECRET for the scheduler, admin role for manual triggers).

import type { SupabaseClient } from "@supabase/supabase-js";
import { evaluateAlert, filterNewTriggers, type AlertRule, type AlertTrigger, type ListingChange } from "@/lib/alerts/evaluate";
import { mapListing, mapPricePoint, mapRetailer, type Row } from "@/lib/data/mappers";
import type { ListingWithRetailer } from "@/lib/domain/types";
import { emailConfigured, sendAlertEmail } from "@/lib/email/resend";
import { serverEnv, siteUrl } from "@/lib/env";
import { emptyStats, ingestListings, runProviderSync, type CatalogEntry, type SyncStats } from "@/lib/ingestion/sync";
import type { ProviderListing } from "@/lib/providers/types";
import { SupabaseIngestionStore } from "@/lib/ingestion/supabase-store";
import { observedLow } from "@/lib/pricing/stats";
import { syncableProviders } from "@/lib/providers/registry";
import { scoreListing } from "@/lib/scoring/deal-score";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export interface JobReport {
  providers: Array<{ key: string; status: string; listingsSeen: number; errors: number; note?: string }>;
  alertEventsCreated: number;
  emailsSent: number;
  emailErrors: number;
  skippedReason?: string;
}

async function loadCatalog(db: SupabaseClient) {
  const [{ data: watches }, { data: brands }] = await Promise.all([
    db.from("watches").select("id, reference, model, collection, dial_color, case_diameter_mm, movement_type, brands(slug, name, aliases)").eq("is_active", true),
    db.from("brands").select("slug, name, aliases"),
  ]);
  const catalog: CatalogEntry[] = ((watches ?? []) as Row[]).map((w) => {
    const b = (Array.isArray(w.brands) ? w.brands[0] : w.brands) as Row;
    return {
      id: w.id as string,
      brandSlug: b.slug as string,
      brandName: b.name as string,
      brandAliases: (b.aliases as string[]) ?? [],
      model: w.model as string,
      collection: w.collection as string,
      reference: w.reference as string,
      dialColor: (w.dial_color as string) ?? null,
      caseDiameterMm: w.case_diameter_mm === null ? null : Number(w.case_diameter_mm),
      movementType: (w.movement_type as CatalogEntry["movementType"]) ?? null,
    };
  });
  return { catalog, brands: ((brands ?? []) as Row[]).map((b) => ({ slug: b.slug as string, name: b.name as string, aliases: (b.aliases as string[]) ?? [] })) };
}

/**
 * Run every configured, enabled provider whose interval has elapsed (or all
 * of them / a chosen one when triggered manually), then evaluate alerts.
 */
export async function runSyncJob(opts: { trigger: "schedule" | "manual"; userId?: string | null; providerKey?: string; budgetMs?: number }): Promise<JobReport> {
  const db = createSupabaseAdminClient();
  const report: JobReport = { providers: [], alertEventsCreated: 0, emailsSent: 0, emailErrors: 0 };
  if (!db) return { ...report, skippedReason: "Supabase service role is not configured (demo mode)." };

  const { catalog, brands } = await loadCatalog(db);
  const { data: providerRows } = await db.from("data_providers").select("key, enabled, sync_interval_minutes, last_success_at");
  const rows = new Map(((providerRows ?? []) as Row[]).map((r) => [r.key as string, r]));
  const store = new SupabaseIngestionStore(db);
  const allChanges: ListingChange[] = [];
  const started = Date.now();
  const budget = opts.budgetMs ?? 240_000;

  for (const provider of syncableProviders()) {
    if (opts.providerKey && provider.key !== opts.providerKey) continue;
    const row = rows.get(provider.key);
    if (!row) {
      report.providers.push({ key: provider.key, status: "skipped", listingsSeen: 0, errors: 0, note: "Not registered in data_providers" });
      continue;
    }
    if (!row.enabled) {
      report.providers.push({ key: provider.key, status: "skipped", listingsSeen: 0, errors: 0, note: "Disabled by admin" });
      continue;
    }
    const intervalMs = Number(row.sync_interval_minutes ?? serverEnv().SYNC_INTERVAL_MINUTES) * 60_000;
    const last = row.last_success_at ? new Date(row.last_success_at as string).getTime() : 0;
    if (opts.trigger === "schedule" && Date.now() - last < intervalMs - 5 * 60_000) {
      report.providers.push({ key: provider.key, status: "skipped", listingsSeen: 0, errors: 0, note: "Not due yet" });
      continue;
    }
    const remaining = budget - (Date.now() - started);
    if (remaining < 10_000) {
      report.providers.push({ key: provider.key, status: "skipped", listingsSeen: 0, errors: 0, note: "Time budget exhausted" });
      continue;
    }
    try {
      const r = await runProviderSync(provider, { store, catalog, brands, trigger: opts.trigger, userId: opts.userId, budgetMs: remaining });
      allChanges.push(...r.changes);
      report.providers.push({ key: provider.key, status: r.status, listingsSeen: r.stats.listingsSeen, errors: r.stats.errorCount });
    } catch (e) {
      console.error(`[sync] ${provider.key} crashed`, e);
      report.providers.push({ key: provider.key, status: "failed", listingsSeen: 0, errors: 1, note: "Unexpected error; see logs" });
    }
  }

  report.alertEventsCreated = await evaluateAlerts(db, allChanges);
  const delivery = await deliverAlertEmails(db);
  report.emailsSent = delivery.sent;
  report.emailErrors = delivery.errors;
  return report;
}

/**
 * Ingest admin-supplied listings (manual entry or CSV import) through the same
 * matching, exclusion and history pipeline as provider syncs, then evaluate alerts.
 */
export async function runImportJob(providerKey: "manual" | "csv_import", items: ProviderListing[], userId: string): Promise<{ stats: SyncStats; alertEventsCreated: number } | { error: string }> {
  const db = createSupabaseAdminClient();
  if (!db) return { error: "Supabase service role is not configured." };
  const { catalog, brands } = await loadCatalog(db);
  const store = new SupabaseIngestionStore(db);
  const stats = emptyStats();
  const logId = await store.startSyncLog(providerKey, "import", userId);
  let changes: ListingChange[] = [];
  try {
    changes = await ingestListings(providerKey, items, { store, catalog, brands, now: new Date(), stats });
  } catch (e) {
    stats.errorCount++;
    stats.errors.push((e as Error).message);
    await store.finishSyncLog(logId, "failed", stats);
    return { error: "Import failed; see the sync log." };
  }
  await store.finishSyncLog(logId, stats.errorCount ? "partial" : "succeeded", stats);
  const alertEventsCreated = await evaluateAlerts(db, changes);
  await deliverAlertEmails(db);
  return { stats, alertEventsCreated };
}

/** Evaluate every active alert. Returns the number of new events stored. */
export async function evaluateAlerts(db: SupabaseClient, changes: ListingChange[]): Promise<number> {
  const { data: alertRows } = await db.from("price_alerts").select("*, watches(model, reference, slug, brands(name))").eq("is_active", true).limit(5000);
  if (!alertRows?.length) return 0;
  const watchIds = [...new Set((alertRows as Row[]).map((a) => a.watch_id as string))];

  const [{ data: listingRows }, { data: retailerRows }, { data: historyRows }, { data: prefRows }] = await Promise.all([
    db.from("listings").select("*").in("watch_id", watchIds).eq("is_excluded", false),
    db.from("retailers").select("*"),
    db.from("price_history").select("*").in("watch_id", watchIds).gte("observed_at", new Date(Date.now() - 400 * 86_400_000).toISOString()),
    db.from("notification_preferences").select("user_id, preferred_retailer_ids"),
  ]);
  const retailers = new Map(((retailerRows ?? []) as Row[]).map((r) => [r.id as string, mapRetailer(r)]));
  const listings: ListingWithRetailer[] = ((listingRows ?? []) as Row[])
    .map((r) => ({ ...mapListing(r), retailer: retailers.get(r.retailer_id as string)! }))
    .filter((l) => l.retailer);
  const history = ((historyRows ?? []) as Row[]).map(mapPricePoint);
  const prefs = new Map(((prefRows ?? []) as Row[]).map((p) => [p.user_id as string, (p.preferred_retailer_ids as string[]) ?? []]));
  const changedListingIds = new Set(changes.map((c) => c.listingId));
  const syncStartedAt = changes.length ? changes.map((c) => c.at).sort()[0] : new Date().toISOString();

  const triggers: AlertTrigger[] = [];
  for (const a of alertRows as Row[]) {
    const watchId = a.watch_id as string;
    const w = a.watches as Row;
    const brand = (Array.isArray(w?.brands) ? w.brands[0] : w?.brands) as Row | undefined;
    const watchListings = listings.filter((l) => l.watchId === watchId);
    const watchHistory = history.filter((p) => p.watchId === watchId);
    const priorHistory = watchHistory.filter((p) => p.observedAt < syncStartedAt || !changedListingIds.has(p.listingId));
    const dealClasses = Object.fromEntries(watchListings.map((l) => [l.id, scoreListing(l, { currentListings: watchListings, history: watchHistory }).classification]));
    const rule: AlertRule = {
      id: a.id as string,
      userId: a.user_id as string,
      watchId,
      kind: a.kind as AlertRule["kind"],
      targetPrice: a.target_price === null ? null : Number(a.target_price),
      percentDrop: a.percent_drop === null ? null : Number(a.percent_drop),
      baselinePrice: a.baseline_price === null ? null : Number(a.baseline_price),
      conditions: (a.conditions as AlertRule["conditions"]) ?? [],
      sellerTypes: (a.seller_types as AlertRule["sellerTypes"]) ?? [],
      retailerIds: (a.retailer_ids as string[]) ?? [],
      cooldownHours: Number(a.cooldown_hours),
      isActive: true,
      lastTriggeredAt: (a.last_triggered_at as string) ?? null,
    };
    triggers.push(
      ...evaluateAlert(rule, {
        watchName: `${brand?.name ?? ""} ${w?.model ?? ""} ${w?.reference ?? ""}`.trim(),
        listings: watchListings,
        changes,
        previousObservedLow: observedLow(priorHistory)?.price ?? null,
        dealClasses,
        preferredRetailerIds: prefs.get(rule.userId) ?? [],
      }),
    );
  }
  if (!triggers.length) return 0;

  const { data: existing } = await db.from("alert_events").select("dedupe_key").in("dedupe_key", triggers.map((t) => t.dedupeKey));
  const fresh = filterNewTriggers(triggers, new Set(((existing ?? []) as Row[]).map((e) => e.dedupe_key as string)));
  if (!fresh.length) return 0;
  // ignoreDuplicates: the unique index on dedupe_key is the final guard against races.
  const { data: inserted, error } = await db
    .from("alert_events")
    .upsert(
      fresh.map((t) => ({ alert_id: t.alertId, user_id: t.userId, listing_id: t.listingId, dedupe_key: t.dedupeKey, kind: t.kind, price: t.price, message: t.message })),
      { onConflict: "dedupe_key", ignoreDuplicates: true },
    )
    .select("alert_id");
  if (error) {
    console.error("[alerts] insert failed", error.message);
    return 0;
  }
  const firedAlertIds = [...new Set(((inserted ?? []) as Row[]).map((r) => r.alert_id as string))];
  if (firedAlertIds.length) await db.from("price_alerts").update({ last_triggered_at: new Date().toISOString() }).in("id", firedAlertIds);
  return inserted?.length ?? 0;
}

/** Send pending alert emails, grouped per user and respecting digest preferences. */
export async function deliverAlertEmails(db: SupabaseClient): Promise<{ sent: number; errors: number }> {
  if (!emailConfigured()) {
    await db.from("alert_events").update({ email_status: "skipped", email_error: "Email delivery not configured" }).eq("email_status", "pending");
    return { sent: 0, errors: 0 };
  }
  const { data: claimed, error } = await db.rpc("claim_pending_alert_events", { batch_size: 200 });
  if (error || !claimed?.length) return { sent: 0, errors: 0 };

  const byUser = new Map<string, Row[]>();
  for (const e of claimed as Row[]) byUser.set(e.user_id as string, [...(byUser.get(e.user_id as string) ?? []), e]);
  const { data: prefRows } = await db.from("notification_preferences").select("*").in("user_id", [...byUser.keys()]);
  const prefs = new Map(((prefRows ?? []) as Row[]).map((p) => [p.user_id as string, p]));
  const { data: alertRows } = await db.from("price_alerts").select("id, watches(slug)").in("id", [...new Set((claimed as Row[]).map((e) => e.alert_id as string))]);
  const slugByAlert = new Map(((alertRows ?? []) as Row[]).map((a) => [a.id as string, ((a.watches as Row)?.slug as string) ?? ""]));

  let sent = 0;
  let errors = 0;
  for (const [userId, events] of byUser) {
    const ids = events.map((e) => e.id as string);
    const p = prefs.get(userId);
    if (!p || !p.email_enabled || p.unsubscribed_at || p.digest_frequency === "off") {
      await db.from("alert_events").update({ email_status: "skipped", email_error: "Email disabled by user" }).in("id", ids);
      continue;
    }
    const freq = p.digest_frequency as string;
    const lastDigest = p.last_digest_sent_at ? new Date(p.last_digest_sent_at as string).getTime() : 0;
    const dueMs = freq === "daily" ? 86_400_000 : freq === "weekly" ? 7 * 86_400_000 : 0;
    if (dueMs && Date.now() - lastDigest < dueMs) {
      await db.from("alert_events").update({ email_status: "pending" }).in("id", ids); // release for a later digest
      continue;
    }
    const { data: userData } = await db.auth.admin.getUserById(userId);
    const email = userData?.user?.email;
    if (!email) {
      await db.from("alert_events").update({ email_status: "failed", email_error: "No email on account" }).in("id", ids);
      errors++;
      continue;
    }
    const result = await sendAlertEmail(
      email,
      events.map((e) => ({ message: e.message as string, watchUrl: `${siteUrl()}/watches/${slugByAlert.get(e.alert_id as string) ?? ""}`, createdAt: e.created_at as string })),
      p.unsubscribe_token as string,
    );
    if (result.ok) {
      sent++;
      await db.from("alert_events").update({ email_status: "sent", email_error: null }).in("id", ids);
      if (dueMs) await db.from("notification_preferences").update({ last_digest_sent_at: new Date().toISOString() }).eq("user_id", userId);
    } else {
      errors++;
      await db.from("alert_events").update({ email_status: "failed", email_error: result.error?.slice(0, 500) ?? "Unknown error" }).in("id", ids);
    }
  }
  return { sent, errors };
}
