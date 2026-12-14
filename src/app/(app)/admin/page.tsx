import type { Metadata } from "next";
import Link from "next/link";
import { Pencil, Plus, RefreshCw, Upload } from "lucide-react";
import { addBrand, addManualListing, importCsv, saveRetailer, saveWatch, setListingExcluded, triggerSync, updateProvider } from "@/app/actions/admin";
import { FormDialog } from "@/components/admin/form-dialog";
import { MatchReviewActions } from "@/components/admin/match-review-row";
import { ActionButton } from "@/components/common/action-button";
import { EmptyState } from "@/components/common/empty-state";
import { PageHeader, Section } from "@/components/common/page-header";
import { Stat, StatRow } from "@/components/common/stat";
import { CheckRow, Field, NativeSelect, TextArea, TextInput } from "@/components/forms/fields";
import { requireAdmin } from "@/lib/auth/session";
import { getExcludedListings, getMatchReviews, getSyncLogs } from "@/lib/data/repository";
import { AVAILABILITY, CONDITIONS, MOVEMENT_TYPES, SELLER_TYPES, WARRANTY_TYPES, type Retailer, type Watch } from "@/lib/domain/types";
import { formatDateTime, formatRelative, humanize } from "@/lib/format";
import { getMarketView } from "@/lib/market/view";
import { CSV_COLUMNS } from "@/lib/providers/csv";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Admin" };

const TABS = [
  { key: "sync", label: "Providers & sync" },
  { key: "review", label: "Match review" },
  { key: "catalog", label: "Catalog" },
  { key: "retailers", label: "Retailers" },
  { key: "listings", label: "Listings & data quality" },
] as const;
type Tab = (typeof TABS)[number]["key"];

const STATUS_TONE: Record<string, string> = { healthy: "text-positive", succeeded: "text-positive", degraded: "text-gold", partial: "text-gold", failing: "text-negative", failed: "text-negative" };

function WatchFields({ w, brands }: { w?: Watch & { isActive?: boolean }; brands: Array<{ id: string; name: string }> }) {
  const k = w?.id.slice(0, 6) ?? "new";
  return (
    <>
      {w && <input type="hidden" name="id" value={w.id} />}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Brand" htmlFor={`${k}-brand`}><NativeSelect id={`${k}-brand`} name="brandId" defaultValue={w?.brandId} required>{brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</NativeSelect></Field>
        <Field label="Slug" htmlFor={`${k}-slug`}><TextInput id={`${k}-slug`} name="slug" required defaultValue={w?.slug} pattern="[a-z0-9-]+" /></Field>
        <Field label="Collection" htmlFor={`${k}-coll`}><TextInput id={`${k}-coll`} name="collection" required defaultValue={w?.collection} /></Field>
        <Field label="Model" htmlFor={`${k}-model`}><TextInput id={`${k}-model`} name="model" required defaultValue={w?.model} /></Field>
        <Field label="Reference (as printed by the maker)" htmlFor={`${k}-ref`}><TextInput id={`${k}-ref`} name="reference" required defaultValue={w?.reference} /></Field>
        <Field label="Variant" htmlFor={`${k}-var`}><TextInput id={`${k}-var`} name="variant" defaultValue={w?.variant ?? ""} /></Field>
        <Field label="Dial colour" htmlFor={`${k}-dial`}><TextInput id={`${k}-dial`} name="dialColor" defaultValue={w?.dialColor ?? ""} /></Field>
        <Field label="Case diameter (mm)" htmlFor={`${k}-dia`}><TextInput id={`${k}-dia`} name="caseDiameterMm" inputMode="decimal" defaultValue={w?.caseDiameterMm ?? ""} /></Field>
        <Field label="Case material" htmlFor={`${k}-case`}><TextInput id={`${k}-case`} name="caseMaterial" defaultValue={w?.caseMaterial ?? ""} /></Field>
        <Field label="Bracelet / strap" htmlFor={`${k}-brace`}><TextInput id={`${k}-brace`} name="braceletMaterial" defaultValue={w?.braceletMaterial ?? ""} /></Field>
        <Field label="Movement" htmlFor={`${k}-mov`}><NativeSelect id={`${k}-mov`} name="movementType" defaultValue={w?.movementType ?? ""}><option value="">Unknown</option>{MOVEMENT_TYPES.map((m) => <option key={m} value={m}>{humanize(m)}</option>)}</NativeSelect></Field>
        <Field label="Official MSRP (USD)" htmlFor={`${k}-msrp`}><TextInput id={`${k}-msrp`} name="officialMsrp" inputMode="decimal" defaultValue={w?.officialMsrp ?? ""} /></Field>
        <Field label="Verification" htmlFor={`${k}-ver`}><NativeSelect id={`${k}-ver`} name="verificationStatus" defaultValue={w?.verificationStatus ?? "unverified"}><option value="verified">Verified</option><option value="unverified">Unverified</option><option value="disputed">Disputed</option></NativeSelect></Field>
        <Field label="Source URL" htmlFor={`${k}-src`}><TextInput id={`${k}-src`} name="verificationSource" type="url" defaultValue={w?.verificationSource ?? ""} placeholder="https://manufacturer page" /></Field>
      </div>
      <CheckRow id={`${k}-msrpv`} name="msrpVerified" value="on" label="MSRP confirmed on the manufacturer’s site today" defaultChecked={Boolean(w?.msrpVerifiedAt)} />
      <CheckRow id={`${k}-active`} name="isActive" value="on" label="Active (shown and synced)" defaultChecked={w?.isActive ?? true} />
    </>
  );
}

function RetailerFields({ r }: { r?: Retailer }) {
  const k = r?.id.slice(0, 6) ?? "newr";
  return (
    <>
      {r && <input type="hidden" name="id" value={r.id} />}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Name" htmlFor={`${k}-name`}><TextInput id={`${k}-name`} name="name" required defaultValue={r?.name} /></Field>
        <Field label="Slug" htmlFor={`${k}-slug`}><TextInput id={`${k}-slug`} name="slug" required defaultValue={r?.slug} pattern="[a-z0-9-]+" /></Field>
        <Field label="Website" htmlFor={`${k}-web`}><TextInput id={`${k}-web`} name="websiteUrl" type="url" defaultValue={r?.websiteUrl ?? ""} /></Field>
        <Field label="Seller type" htmlFor={`${k}-type`}><NativeSelect id={`${k}-type`} name="sellerType" defaultValue={r?.sellerType ?? "grey_market"}>{SELLER_TYPES.map((s) => <option key={s} value={s}>{humanize(s)}</option>)}</NativeSelect></Field>
        <Field label="Reliability (0–100)" htmlFor={`${k}-rel`}><TextInput id={`${k}-rel`} name="reliabilityScore" type="number" min={0} max={100} required defaultValue={r ? Math.round(r.reliabilityScore * 100) : 50} /></Field>
        <Field label="Default shipping (USD)" htmlFor={`${k}-ship`}><TextInput id={`${k}-ship`} name="defaultShipping" inputMode="decimal" defaultValue={r?.defaultShipping ?? ""} placeholder="Unknown" /></Field>
        <Field label="Collects sales tax" htmlFor={`${k}-tax`}><NativeSelect id={`${k}-tax`} name="collectsSalesTax" defaultValue={r?.collectsSalesTax === null || r?.collectsSalesTax === undefined ? "unknown" : r.collectsSalesTax ? "yes" : "no"}><option value="unknown">Unknown</option><option value="yes">Yes</option><option value="no">No</option></NativeSelect></Field>
        <Field label="Return window (days)" htmlFor={`${k}-ret`}><TextInput id={`${k}-ret`} name="returnPolicyDays" type="number" min={0} max={365} defaultValue={r?.returnPolicyDays ?? ""} /></Field>
        <Field label="Affiliate programme" htmlFor={`${k}-aff`}><TextInput id={`${k}-aff`} name="affiliateProgram" defaultValue={r?.affiliateProgram ?? ""} /></Field>
      </div>
      <CheckRow id={`${k}-active`} name="isActive" value="on" label="Active" defaultChecked={r?.isActive ?? true} />
    </>
  );
}

export default async function AdminPage({ searchParams }: PageProps<"/admin">) {
  await requireAdmin();
  const sp = await searchParams;
  const tab: Tab = TABS.some((t) => t.key === sp.tab) ? (sp.tab as Tab) : "sync";
  const [view, logs, reviews, excluded, db] = await Promise.all([getMarketView(), getSyncLogs(40), getMatchReviews("pending"), getExcludedListings(), createSupabaseServerClient()]);
  // The admin catalog includes inactive watches, which the public market view leaves out.
  const { data: activeRows } = db ? await db.from("watches").select("id, is_active") : { data: null };
  const activeById = new Map((activeRows ?? []).map((r) => [r.id as string, Boolean(r.is_active)]));
  const watchOptions = view.watches.map((w) => ({ id: w.id, label: `${w.brandName} ${w.model} · ${w.reference}` })).sort((a, b) => a.label.localeCompare(b.label));
  const brands = view.brands.map((b) => ({ id: b.id, name: b.name }));
  const stale = view.listings.filter((l) => l.freshness === "stale" && l.availability !== "out_of_stock");
  const lowConfidence = view.listings.filter((l) => l.matchConfidence !== null && l.matchConfidence < 0.9);
  const syncable = view.providers.filter((p) => p.kind === "api" || p.kind === "affiliate_feed");

  return (
    <div className="space-y-8">
      <PageHeader eyebrow="Administration" title="Admin" description="Data sources, catalog, match review and data quality. Every change here is checked against your admin role on the server and by database policies." />
      <StatRow>
        <Stat label="Pending reviews" value={reviews.length} accent={reviews.length > 0} />
        <Stat label="Stale listings" value={stale.length} hint="not checked for 24h+" />
        <Stat label="Excluded listings" value={excluded.length} />
        <Stat label="Failing providers" value={view.providers.filter((p) => p.status === "failing").length} />
      </StatRow>

      <nav aria-label="Admin sections" className="flex flex-wrap gap-1 border-b">
        {TABS.map((t) => (
          <Link key={t.key} href={`/admin?tab=${t.key}`} aria-current={tab === t.key ? "page" : undefined} className={cn("-mb-px border-b-2 border-transparent px-3 py-2 text-sm text-muted-foreground hover:text-foreground", tab === t.key && "border-gold text-foreground")}>
            {t.label}{t.key === "review" && reviews.length > 0 && <span className="tnum ml-1.5 text-gold">{reviews.length}</span>}
          </Link>
        ))}
      </nav>

      {tab === "sync" && (
        <div className="space-y-10">
          <Section title="Data providers" description="The scheduler runs the sync once a day (see vercel.json); each provider can have a longer interval. Planned providers are not connected and are never scraped." action={<ActionButton action={triggerSync.bind(null, null)} variant="default"><RefreshCw className="size-3.5" /> Run all syncs now</ActionButton>}>
            <div className="overflow-x-auto border">
              <table className="w-full min-w-[820px] text-sm">
                <thead><tr className="border-b text-left text-xs text-muted-foreground"><th className="px-3 py-2 font-normal">Provider</th><th className="px-3 py-2 font-normal">Kind</th><th className="px-3 py-2 font-normal">Status</th><th className="px-3 py-2 font-normal">Last success</th><th className="px-3 py-2 font-normal">Interval</th><th className="px-3 py-2"><span className="sr-only">Actions</span></th></tr></thead>
                <tbody>
                  {view.providers.map((p) => (
                    <tr key={p.key} className="border-b align-top last:border-0">
                      <td className="px-3 py-3"><div>{p.name}</div><p className="max-w-80 text-[0.7rem] text-muted-foreground">{p.notes}</p></td>
                      <td className="px-3 py-3 text-xs">{humanize(p.kind)}</td>
                      <td className={cn("px-3 py-3 text-xs font-medium", STATUS_TONE[p.status] ?? "text-muted-foreground")}>{humanize(p.status)}{p.consecutiveFailures > 0 && <span className="block font-normal text-muted-foreground">{p.consecutiveFailures} failure(s) in a row</span>}</td>
                      <td className="px-3 py-3 text-xs">{p.lastSuccessAt ? formatRelative(p.lastSuccessAt) : "Never"}</td>
                      <td className="tnum px-3 py-3 text-xs">{p.kind === "planned" || p.kind === "manual" || p.kind === "csv" ? "—" : `${Math.round(p.syncIntervalMinutes / 60)}h`}</td>
                      <td className="px-3 py-3 text-right whitespace-nowrap">
                        {syncable.includes(p) && (
                          <>
                            <ActionButton action={triggerSync.bind(null, p.key)}><RefreshCw className="size-3.5" /> Sync</ActionButton>
                            <FormDialog trigger={<><Pencil className="size-3.5" /> Settings</>} triggerVariant="ghost" title={p.name} action={updateProvider} submitLabel="Save">
                              <input type="hidden" name="key" value={p.key} />
                              <CheckRow id={`p-${p.key}-en`} name="enabled" value="on" label="Enabled" defaultChecked={p.enabled} />
                              <Field label="Sync interval (minutes)" htmlFor={`p-${p.key}-int`} hint="Minimum 15. The scheduler runs daily; shorter intervals only take effect with manual syncs or a more frequent schedule."><TextInput id={`p-${p.key}-int`} name="syncIntervalMinutes" type="number" min={15} max={10080} defaultValue={p.syncIntervalMinutes} required /></Field>
                            </FormDialog>
                          </>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Section>
          <Section title="Sync log" description="Most recent 40 runs.">
            {logs.length === 0 ? <EmptyState title="No syncs yet" /> : (
              <div className="overflow-x-auto border">
                <table className="w-full min-w-[820px] text-xs">
                  <thead><tr className="border-b text-left text-muted-foreground"><th className="px-3 py-2 font-normal">Started</th><th className="px-3 py-2 font-normal">Provider</th><th className="px-3 py-2 font-normal">Trigger</th><th className="px-3 py-2 font-normal">Status</th><th className="px-3 py-2 text-right font-normal">Seen</th><th className="px-3 py-2 text-right font-normal">New</th><th className="px-3 py-2 text-right font-normal">Price changes</th><th className="px-3 py-2 text-right font-normal">Review</th><th className="px-3 py-2 text-right font-normal">Excluded</th><th className="px-3 py-2 font-normal">Errors</th></tr></thead>
                  <tbody>
                    {logs.map((l) => (
                      <tr key={l.id} className="border-b last:border-0">
                        <td className="px-3 py-2 whitespace-nowrap">{formatDateTime(l.startedAt)}</td>
                        <td className="px-3 py-2">{l.providerKey}</td>
                        <td className="px-3 py-2">{l.trigger}</td>
                        <td className={cn("px-3 py-2 font-medium", STATUS_TONE[l.status] ?? "text-muted-foreground")}>{l.status}</td>
                        <td className="tnum px-3 py-2 text-right">{l.listingsSeen}</td>
                        <td className="tnum px-3 py-2 text-right">{l.listingsCreated}</td>
                        <td className="tnum px-3 py-2 text-right">{l.priceChanges}</td>
                        <td className="tnum px-3 py-2 text-right">{l.queuedForReview}</td>
                        <td className="tnum px-3 py-2 text-right">{l.excluded}</td>
                        <td className="max-w-72 truncate px-3 py-2 text-muted-foreground" title={l.errorSummary ?? undefined}>{l.errorCount ? `${l.errorCount}: ${l.errorSummary ?? ""}` : "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Section>
        </div>
      )}

      {tab === "review" && (
        <Section title="Pending match reviews" description="Listings the matcher wasn’t confident about. Approving assigns the listing (and its price history) to the chosen reference. Never approve a different dial, size or movement variant.">
          {reviews.length === 0 ? <EmptyState title="Nothing to review" description="New uncertain matches appear here after each sync." /> : (
            <ul className="divide-y border-y">
              {reviews.map((r) => (
                <li key={r.id} className="grid gap-3 py-4 lg:grid-cols-[minmax(0,3fr)_auto] lg:items-center">
                  <div className="min-w-0">
                    <p className="text-sm">{r.rawTitle}</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {r.providerKey ?? "unknown source"} · ref {r.rawReference ?? "none found"} · confidence {r.confidence === null ? "—" : r.confidence.toFixed(2)} · {formatRelative(r.createdAt)}
                    </p>
                    {r.reasons.length > 0 && <p className="mt-1 text-[0.7rem] text-muted-foreground">{r.reasons.join(" · ")}</p>}
                  </div>
                  <MatchReviewActions reviewId={r.id} candidateId={r.candidateWatchId} watches={watchOptions} disabled={view.mode === "demo"} />
                </li>
              ))}
            </ul>
          )}
        </Section>
      )}

      {tab === "catalog" && (
        <Section
          title={`Catalog (${view.watches.length} active)`}
          description="Each reference is its own entry; variants are never merged. Only mark a watch verified with a manufacturer source."
          action={
            <div className="flex gap-2">
              <FormDialog trigger={<><Plus className="size-3.5" /> Brand</>} title="Add brand" action={addBrand} submitLabel="Add brand">
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Name" htmlFor="b-name"><TextInput id="b-name" name="name" required /></Field>
                  <Field label="Slug" htmlFor="b-slug"><TextInput id="b-slug" name="slug" required pattern="[a-z0-9-]+" /></Field>
                  <Field label="Country" htmlFor="b-country"><TextInput id="b-country" name="country" /></Field>
                  <Field label="Website" htmlFor="b-web"><TextInput id="b-web" name="websiteUrl" type="url" /></Field>
                </div>
                <Field label="Aliases (comma-separated)" htmlFor="b-alias" hint="Other spellings sellers use, for matching."><TextInput id="b-alias" name="aliases" /></Field>
              </FormDialog>
              <FormDialog trigger={<><Plus className="size-3.5" /> Watch</>} triggerVariant="default" title="Add watch" action={saveWatch} submitLabel="Add watch" wide>
                <WatchFields brands={brands} />
              </FormDialog>
            </div>
          }
        >
          <div className="overflow-x-auto border">
            <table className="w-full min-w-[760px] text-sm">
              <thead><tr className="border-b text-left text-xs text-muted-foreground"><th className="px-3 py-2 font-normal">Watch</th><th className="px-3 py-2 font-normal">Reference</th><th className="px-3 py-2 font-normal">Verification</th><th className="px-3 py-2 font-normal">MSRP</th><th className="px-3 py-2 text-right font-normal">Listings</th><th className="px-3 py-2"><span className="sr-only">Edit</span></th></tr></thead>
              <tbody>
                {view.watches.map((w) => (
                  <tr key={w.id} className="border-b last:border-0">
                    <td className="px-3 py-2.5"><Link href={`/watches/${w.slug}`} className="hover:text-gold"><span className="text-muted-foreground">{w.brandName}</span> {w.model}</Link></td>
                    <td className="px-3 py-2.5 font-mono text-xs">{w.reference}</td>
                    <td className={cn("px-3 py-2.5 text-xs", w.verificationStatus === "verified" ? "text-positive" : "text-muted-foreground")}>{humanize(w.verificationStatus)}</td>
                    <td className="tnum px-3 py-2.5 text-xs">{w.officialMsrp ? `$${w.officialMsrp}${w.msrpVerifiedAt ? "" : " (unconfirmed)"}` : "—"}</td>
                    <td className="tnum px-3 py-2.5 text-right">{view.summaries.get(w.id)?.activeListings ?? 0}</td>
                    <td className="px-3 py-2.5 text-right">
                      <FormDialog trigger={<><Pencil className="size-3.5" /> Edit</>} triggerVariant="ghost" title={`Edit ${w.brandName} ${w.model}`} action={saveWatch} submitLabel="Save" wide>
                        <WatchFields w={{ ...w, isActive: activeById.get(w.id) ?? true }} brands={brands} />
                      </FormDialog>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>
      )}

      {tab === "retailers" && (
        <Section title="Retailers" description="Reliability feeds 10% of each deal score. Base it on documented policies (returns, authenticity guarantees), not on affiliate status." action={<FormDialog trigger={<><Plus className="size-3.5" /> Retailer</>} triggerVariant="default" title="Add retailer" action={saveRetailer} submitLabel="Add retailer" wide><RetailerFields /></FormDialog>}>
          <ul className="divide-y border-y">
            {view.retailers.map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-4 py-3 text-sm">
                <div><span>{r.name}</span><span className="ml-2 text-xs text-muted-foreground">{humanize(r.sellerType)} · reliability {Math.round(r.reliabilityScore * 100)}{r.isActive ? "" : " · inactive"}</span></div>
                <FormDialog trigger={<><Pencil className="size-3.5" /> Edit</>} triggerVariant="ghost" title={`Edit ${r.name}`} action={saveRetailer} submitLabel="Save" wide><RetailerFields r={r} /></FormDialog>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {tab === "listings" && (
        <div className="space-y-10">
          <Section
            title="Add listings"
            description="Manual entries and CSV imports go through the same matching, exclusion and history pipeline as API syncs."
            action={
              <div className="flex gap-2">
                <FormDialog trigger={<><Plus className="size-3.5" /> Manual listing</>} title="Add a listing manually" description="Only enter listings you have seen on the retailer’s site." action={addManualListing} submitLabel="Add listing" wide>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field label="Retailer" htmlFor="m-ret"><NativeSelect id="m-ret" name="retailerSlug" required>{view.retailers.filter((r) => r.isActive).map((r) => <option key={r.id} value={r.slug}>{r.name}</option>)}</NativeSelect></Field>
                    <Field label="Retailer’s item ID or SKU" htmlFor="m-ext"><TextInput id="m-ext" name="externalId" required /></Field>
                    <Field label="Listing title" htmlFor="m-title" className="sm:col-span-2"><TextInput id="m-title" name="title" required /></Field>
                    <Field label="Listing URL" htmlFor="m-url" className="sm:col-span-2"><TextInput id="m-url" name="url" type="url" required placeholder="https://" /></Field>
                    <Field label="Price" htmlFor="m-price"><TextInput id="m-price" name="price" inputMode="decimal" required /></Field>
                    <Field label="Currency" htmlFor="m-cur"><TextInput id="m-cur" name="currency" defaultValue="USD" maxLength={3} /></Field>
                    <Field label="Shipping" htmlFor="m-ship"><TextInput id="m-ship" name="shippingCost" inputMode="decimal" placeholder="Unknown" /></Field>
                    <Field label="Brand" htmlFor="m-brand"><TextInput id="m-brand" name="brand" /></Field>
                    <Field label="Reference" htmlFor="m-ref"><TextInput id="m-ref" name="reference" /></Field>
                    <Field label="Condition" htmlFor="m-cond"><NativeSelect id="m-cond" name="condition" defaultValue="new">{CONDITIONS.map((c) => <option key={c} value={c}>{humanize(c)}</option>)}</NativeSelect></Field>
                    <Field label="Warranty" htmlFor="m-war"><NativeSelect id="m-war" name="warranty" defaultValue="unknown">{WARRANTY_TYPES.map((c) => <option key={c} value={c}>{humanize(c)}</option>)}</NativeSelect></Field>
                    <Field label="Warranty months" htmlFor="m-warm"><TextInput id="m-warm" name="warrantyMonths" type="number" min={0} max={120} /></Field>
                    <Field label="Availability" htmlFor="m-av"><NativeSelect id="m-av" name="availability" defaultValue="in_stock">{AVAILABILITY.map((c) => <option key={c} value={c}>{humanize(c)}</option>)}</NativeSelect></Field>
                  </div>
                </FormDialog>
                <FormDialog trigger={<><Upload className="size-3.5" /> CSV import</>} triggerVariant="default" title="Import listings from CSV" description={`Columns: ${CSV_COLUMNS.join(", ")}. Required: external_id, retailer_slug, title, url, price. Up to 5,000 rows / 2 MB.`} action={importCsv} submitLabel="Import" wide>
                  <Field label="CSV file" htmlFor="csv-file"><input id="csv-file" name="file" type="file" accept=".csv,text/csv" className="text-sm file:mr-3 file:rounded-sm file:border file:bg-transparent file:px-2.5 file:py-1 file:text-sm" /></Field>
                  <Field label="…or paste CSV" htmlFor="csv-text"><TextArea id="csv-text" name="csv" rows={6} className="font-mono text-xs" /></Field>
                </FormDialog>
              </div>
            }
          >
            <p className="text-xs text-muted-foreground">Listings with low match confidence: {lowConfidence.length}. Stale listings: {stale.length}.</p>
          </Section>

          <Section title="Stale listings" description="Active listings not re-checked in over 24 hours. Their deal scores lose freshness points.">
            {stale.length === 0 ? <EmptyState title="No stale listings" /> : (
              <ul className="divide-y border-y text-sm">
                {stale.slice(0, 50).map((l) => (
                  <li key={l.id} className="flex items-center justify-between gap-4 py-2.5">
                    <span className="min-w-0 truncate">{l.title}<span className="ml-2 text-xs text-muted-foreground">{l.retailer.name} · checked {formatRelative(l.lastCheckedAt)}</span></span>
                    <ActionButton action={setListingExcluded.bind(null, l.id, true)} confirm="Remove this listing from the site?">Remove</ActionButton>
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <Section title="Excluded listings" description="Accessories, parts, counterfeits and listings removed by an admin. Hidden from users.">
            {excluded.length === 0 ? <EmptyState title="No excluded listings" /> : (
              <ul className="divide-y border-y text-sm">
                {excluded.map((l) => (
                  <li key={l.id} className="flex items-center justify-between gap-4 py-2.5">
                    <span className="min-w-0 truncate">{l.title}<span className="ml-2 text-xs text-muted-foreground">{l.reason ?? "no reason"} · {formatRelative(l.lastCheckedAt)}</span></span>
                    <ActionButton action={setListingExcluded.bind(null, l.id, false)}>Restore</ActionButton>
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </div>
      )}
    </div>
  );
}
