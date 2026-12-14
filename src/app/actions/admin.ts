"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { actionContext, dbError, FAIL, isFailure, OK, parseForm, uuid, type ActionResult, type Failure } from "@/lib/auth/action";
import { AVAILABILITY, CONDITIONS, MOVEMENT_TYPES, SELLER_TYPES, WARRANTY_TYPES } from "@/lib/domain/types";
import { runImportJob, runSyncJob } from "@/lib/jobs/jobs";
import { normalizeReference } from "@/lib/matching/normalize";
import { csvToListings } from "@/lib/providers/csv";
import { isSafeUrl } from "@/lib/security/url";
import type { SupabaseClient } from "@supabase/supabase-js";

// Every admin action re-checks the role server-side. RLS (is_admin()) is the
// second line of defence for the request-scoped client.

async function adminContext(): Promise<{ db: SupabaseClient; userId: string } | Failure> {
  const ctx = await actionContext();
  if (isFailure(ctx)) return ctx;
  const { data } = await ctx.db.from("profiles").select("role").eq("id", ctx.userId).maybeSingle();
  if (data?.role !== "admin") return FAIL("Administrator access required.");
  return ctx;
}

const done = (message: string) => {
  revalidatePath("/", "layout");
  return OK(message);
};

const slug = z.string().trim().toLowerCase().regex(/^[a-z0-9-]{1,120}$/, "lowercase letters, numbers and hyphens only");
const optText = (max: number) => z.string().trim().max(max).optional();
const httpsUrl = z.string().trim().url().refine((u) => isSafeUrl(u), "must be a public https URL");

// --- Catalog ------------------------------------------------------------------

const watchSchema = z.object({
  id: uuid.optional(),
  brandId: uuid,
  slug,
  collection: z.string().trim().min(1).max(80),
  model: z.string().trim().min(1).max(120),
  reference: z.string().trim().min(2).max(60),
  variant: optText(120),
  dialColor: optText(60),
  caseMaterial: optText(80),
  braceletMaterial: optText(80),
  movementType: z.enum(MOVEMENT_TYPES).optional(),
  caseDiameterMm: z.coerce.number().min(10).max(70).optional(),
  officialMsrp: z.coerce.number().positive().max(10_000_000).optional(),
  msrpVerified: z.enum(["on"]).optional(),
  verificationStatus: z.enum(["verified", "unverified", "disputed"]),
  verificationSource: httpsUrl.optional(),
  isActive: z.enum(["on"]).optional(),
});

export async function saveWatch(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const ctx = await adminContext();
  if (isFailure(ctx)) return ctx;
  const v = parseForm(watchSchema, form);
  if (isFailure(v)) return v;
  if (v.verificationStatus === "verified" && !v.verificationSource) return FAIL("A verified watch needs a source URL.");
  const { data: brand } = await ctx.db.from("brands").select("slug").eq("id", v.brandId).maybeSingle();
  if (!brand) return FAIL("Unknown brand.");
  const row = {
    brand_id: v.brandId,
    slug: v.slug,
    collection: v.collection,
    model: v.model,
    reference: v.reference,
    reference_normalized: normalizeReference(v.reference, brand.slug as string),
    variant: v.variant ?? null,
    dial_color: v.dialColor ?? null,
    case_material: v.caseMaterial ?? null,
    bracelet_material: v.braceletMaterial ?? null,
    movement_type: v.movementType ?? null,
    case_diameter_mm: v.caseDiameterMm ?? null,
    official_msrp: v.officialMsrp ?? null,
    // An MSRP only counts as verified when an admin confirms it against the manufacturer.
    msrp_verified_at: v.officialMsrp && v.msrpVerified ? new Date().toISOString() : null,
    verification_status: v.verificationStatus,
    verification_source: v.verificationSource ?? null,
    is_active: v.isActive === "on",
  };
  const { error } = v.id ? await ctx.db.from("watches").update(row).eq("id", v.id) : await ctx.db.from("watches").insert(row);
  if (error) return error.code === "23505" ? FAIL("A watch with that slug or reference already exists.") : dbError(error);
  return done(v.id ? "Watch updated." : "Watch added to the catalog.");
}

const brandSchema = z.object({
  slug,
  name: z.string().trim().min(1).max(80),
  aliases: optText(300),
  country: optText(60),
  websiteUrl: httpsUrl.optional(),
});

export async function addBrand(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const ctx = await adminContext();
  if (isFailure(ctx)) return ctx;
  const v = parseForm(brandSchema, form);
  if (isFailure(v)) return v;
  const aliases = (v.aliases ?? "").split(",").map((a) => a.trim().toLowerCase()).filter(Boolean).slice(0, 20);
  const { error } = await ctx.db.from("brands").insert({ slug: v.slug, name: v.name, aliases, country: v.country ?? null, website_url: v.websiteUrl ?? null });
  if (error) return error.code === "23505" ? FAIL("That brand already exists.") : dbError(error);
  return done("Brand added.");
}

// --- Retailers ----------------------------------------------------------------

const retailerSchema = z.object({
  id: uuid.optional(),
  slug,
  name: z.string().trim().min(1).max(80),
  websiteUrl: httpsUrl.optional(),
  sellerType: z.enum(SELLER_TYPES),
  reliabilityScore: z.coerce.number().min(0).max(100),
  defaultShipping: z.coerce.number().min(0).max(10_000).optional(),
  collectsSalesTax: z.enum(["yes", "no", "unknown"]),
  returnPolicyDays: z.coerce.number().int().min(0).max(365).optional(),
  affiliateProgram: optText(80),
  isActive: z.enum(["on"]).optional(),
});

export async function saveRetailer(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const ctx = await adminContext();
  if (isFailure(ctx)) return ctx;
  const v = parseForm(retailerSchema, form);
  if (isFailure(v)) return v;
  const row = {
    slug: v.slug,
    name: v.name,
    website_url: v.websiteUrl ?? null,
    seller_type: v.sellerType,
    reliability_score: Math.round(v.reliabilityScore) / 100,
    default_shipping: v.defaultShipping ?? null,
    collects_sales_tax: v.collectsSalesTax === "unknown" ? null : v.collectsSalesTax === "yes",
    return_policy_days: v.returnPolicyDays ?? null,
    affiliate_program: v.affiliateProgram ?? null,
    is_active: v.isActive === "on",
  };
  const { error } = v.id ? await ctx.db.from("retailers").update(row).eq("id", v.id) : await ctx.db.from("retailers").insert(row);
  if (error) return error.code === "23505" ? FAIL("A retailer with that slug already exists.") : dbError(error);
  return done(v.id ? "Retailer updated." : "Retailer added.");
}

// --- Match review -------------------------------------------------------------

export async function resolveMatch(reviewId: string, decision: "approved" | "rejected", watchId: string | null): Promise<ActionResult> {
  const ctx = await adminContext();
  if (isFailure(ctx)) return ctx;
  if (!uuid.safeParse(reviewId).success || (watchId !== null && !uuid.safeParse(watchId).success)) return FAIL("Invalid request.");
  if (decision === "approved" && !watchId) return FAIL("Choose the watch this listing belongs to.");
  const { data: review } = await ctx.db.from("product_match_reviews").select("listing_id, status").eq("id", reviewId).maybeSingle();
  if (!review) return FAIL("Review not found.");
  if (review.status !== "pending") return FAIL("This review was already resolved.");
  const listingId = review.listing_id as string | null;
  if (listingId) {
    const patch = decision === "approved"
      ? { watch_id: watchId, match_confidence: 1, is_excluded: false, exclusion_reason: null }
      : { watch_id: null, is_excluded: true, exclusion_reason: "Rejected in match review" };
    const { error } = await ctx.db.from("listings").update(patch).eq("id", listingId);
    if (error) return dbError(error);
    // Re-point the listing's observations so its history counts toward the right watch.
    await ctx.db.from("price_history").update({ watch_id: decision === "approved" ? watchId : null }).eq("listing_id", listingId);
  }
  const { error } = await ctx.db
    .from("product_match_reviews")
    .update({ status: decision, resolved_watch_id: decision === "approved" ? watchId : null, reviewed_by: ctx.userId, reviewed_at: new Date().toISOString() })
    .eq("id", reviewId);
  if (error) return dbError(error);
  return done(decision === "approved" ? "Match approved." : "Listing rejected and excluded.");
}

// --- Listings & data quality --------------------------------------------------

export async function setListingExcluded(listingId: string, excluded: boolean): Promise<ActionResult> {
  const ctx = await adminContext();
  if (isFailure(ctx)) return ctx;
  if (!uuid.safeParse(listingId).success) return FAIL("Invalid listing.");
  const { error } = await ctx.db
    .from("listings")
    .update({ is_excluded: excluded, exclusion_reason: excluded ? "Removed by an administrator" : null })
    .eq("id", listingId);
  if (error) return dbError(error);
  return done(excluded ? "Listing removed from the site." : "Listing restored.");
}

const manualSchema = z.object({
  retailerSlug: slug,
  externalId: z.string().trim().min(1).max(120),
  title: z.string().trim().min(3).max(300),
  url: httpsUrl,
  price: z.coerce.number().positive().max(10_000_000),
  currency: z.string().trim().length(3).default("USD"),
  shippingCost: z.coerce.number().min(0).max(10_000).optional(),
  brand: optText(80),
  reference: optText(60),
  condition: z.enum(CONDITIONS),
  warranty: z.enum(WARRANTY_TYPES),
  warrantyMonths: z.coerce.number().int().min(0).max(120).optional(),
  availability: z.enum(AVAILABILITY),
});

export async function addManualListing(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const ctx = await adminContext();
  if (isFailure(ctx)) return ctx;
  const v = parseForm(manualSchema, form);
  if (isFailure(v)) return v;
  const r = await runImportJob(
    "manual",
    [{ ...v, currency: v.currency.toUpperCase(), shippingCost: v.shippingCost ?? null, brand: v.brand ?? null, reference: v.reference ?? null, warrantyMonths: v.warrantyMonths ?? null }],
    ctx.userId,
  );
  if ("error" in r) return FAIL(r.error);
  revalidatePath("/", "layout");
  const s = r.stats;
  if (s.errorCount) return FAIL(s.errors[0] ?? "The listing could not be saved.");
  if (s.excluded) return OK("Saved, but excluded as a non-watch or accessory listing. Review it under Data quality.");
  if (s.queuedForReview) return OK("Saved. No confident catalog match, so it was queued for review.");
  return OK(s.listingsCreated ? "Listing added and matched." : "Existing listing updated.");
}

export async function importCsv(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const ctx = await adminContext();
  if (isFailure(ctx)) return ctx;
  const file = form.get("file");
  const pasted = form.get("csv");
  let text = typeof pasted === "string" ? pasted : "";
  if (file instanceof File && file.size > 0) {
    if (file.size > 2 * 1024 * 1024) return FAIL("CSV files are limited to 2 MB.");
    text = await file.text();
  }
  if (!text.trim()) return FAIL("Choose a CSV file or paste CSV text.");
  const parsed = csvToListings(text);
  if (parsed.listings.length === 0) return FAIL(parsed.errors[0] ? `Line ${parsed.errors[0].line}: ${parsed.errors[0].message}` : "No rows to import.");
  const r = await runImportJob("csv_import", parsed.listings, ctx.userId);
  if ("error" in r) return FAIL(r.error);
  revalidatePath("/", "layout");
  const s = r.stats;
  const skipped = parsed.errors.length ? ` ${parsed.errors.length} row(s) skipped (first: line ${parsed.errors[0].line}, ${parsed.errors[0].message}).` : "";
  return OK(`Imported ${s.listingsSeen} row(s): ${s.listingsCreated} new, ${s.listingsUpdated} updated, ${s.queuedForReview} for review, ${s.excluded} excluded, ${s.errorCount} error(s).${skipped}`);
}

// --- Providers & sync -----------------------------------------------------------

const providerSchema = z.object({
  key: z.string().regex(/^[a-z0-9_]{1,40}$/),
  enabled: z.enum(["on"]).optional(),
  syncIntervalMinutes: z.coerce.number().int().min(15).max(10_080),
});

export async function updateProvider(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const ctx = await adminContext();
  if (isFailure(ctx)) return ctx;
  const v = parseForm(providerSchema, form);
  if (isFailure(v)) return v;
  const { error } = await ctx.db.from("data_providers").update({ enabled: v.enabled === "on", sync_interval_minutes: v.syncIntervalMinutes }).eq("key", v.key);
  if (error) return dbError(error);
  return done("Provider settings saved.");
}

export async function triggerSync(providerKey: string | null): Promise<ActionResult> {
  const ctx = await adminContext();
  if (isFailure(ctx)) return ctx;
  if (providerKey !== null && !/^[a-z0-9_]{1,40}$/.test(providerKey)) return FAIL("Invalid provider.");
  try {
    const report = await runSyncJob({ trigger: "manual", userId: ctx.userId, providerKey: providerKey ?? undefined, budgetMs: 50_000 });
    revalidatePath("/", "layout");
    if (report.skippedReason) return FAIL(report.skippedReason);
    const ran = report.providers.filter((p) => p.status !== "skipped");
    if (ran.length === 0) return FAIL(report.providers.map((p) => `${p.key}: ${p.note ?? p.status}`).join("; ") || "No syncable providers are configured.");
    return OK(`Sync finished: ${ran.map((p) => `${p.key} ${p.status} (${p.listingsSeen} seen)`).join(", ")}. ${report.alertEventsCreated} alert(s) triggered.`);
  } catch (e) {
    console.error("[admin] manual sync failed", e);
    return FAIL("Sync failed. Check the sync logs.");
  }
}
