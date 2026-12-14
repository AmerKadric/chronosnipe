import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BadgeCheck, CircleQuestionMark } from "lucide-react";
import { DemoTag, FreshnessLabel } from "@/components/common/data-status";
import { EmptyState } from "@/components/common/empty-state";
import { Section } from "@/components/common/page-header";
import { PriceDelta } from "@/components/common/price-delta";
import { WatchFace } from "@/components/common/watch-face";
import { ListingsTable } from "@/components/watch/listings-table";
import { PriceHistoryChart, type SegmentSeries } from "@/components/watch/price-history-chart";
import { SpecsTable } from "@/components/watch/specs-table";
import { WatchActions } from "@/components/watch/watch-actions";
import { getSessionUser } from "@/lib/auth/session";
import { isSupabaseConfigured } from "@/lib/env";
import { formatDate, formatDateTime, formatMoney } from "@/lib/format";
import { getMarketView } from "@/lib/market/view";
import { dailySeries, segmentOf, SEGMENT_LABEL, type MarketSegment } from "@/lib/pricing/stats";
import { getWatchlists } from "@/lib/user/data";

export async function generateMetadata({ params }: PageProps<"/watches/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const view = await getMarketView();
  const w = view.watchBySlug.get(slug);
  return { title: w ? `${w.brandName} ${w.model} ${w.reference}` : "Watch not found" };
}

export default async function WatchPage({ params }: PageProps<"/watches/[slug]">) {
  const { slug } = await params;
  const [view, user] = await Promise.all([getMarketView(), getSessionUser()]);
  const watch = view.watchBySlug.get(slug);
  if (!watch) notFound();
  const demo = view.mode === "demo";
  const summary = view.summaries.get(watch.id)!;
  const history = view.idx.historyByWatch.get(watch.id) ?? [];
  const scored = view.scored.filter((s) => s.watch.id === watch.id);
  const lists = user ? (await getWatchlists(user.id)).lists : [];

  // One series for all observations, plus one per market segment so new,
  // grey-market and pre-owned prices can be viewed separately.
  const segments: SegmentSeries[] = [{ key: "all", label: "All listings", points: dailySeries(history, "all", view.now) }];
  for (const seg of ["new_authorized", "new_grey", "pre_owned"] as MarketSegment[]) {
    const pts = history.filter((p) => segmentOf(p.condition, p.sellerType) === seg);
    if (pts.length) segments.push({ key: seg, label: SEGMENT_LABEL[seg], points: dailySeries(pts, "all", view.now) });
  }
  const msrpVerified = watch.officialMsrp !== null && watch.msrpVerifiedAt !== null;
  const watchName = `${watch.brandName} ${watch.model} · ${watch.reference}`;

  return (
    <div className="space-y-12">
      <nav aria-label="Breadcrumb" className="text-xs text-muted-foreground">
        <Link href="/watches" className="hover:text-foreground">Explore</Link>
        <span className="mx-2">/</span>
        <Link href={`/watches?brand=${watch.brandSlug}`} className="hover:text-foreground">{watch.brandName}</Link>
        <span className="mx-2">/</span>
        <span className="text-foreground/80">{watch.model}</span>
      </nav>

      <div className="grid gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <figure className="relative flex aspect-square items-center justify-center border bg-surface p-10">
          {watch.imageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- licensed remote image
            <img src={watch.imageUrl} alt={watchName} className="max-h-full object-contain" />
          ) : (
            <WatchFace dialColor={watch.dialColor} chrono={watch.specs?.complications.includes("Chronograph")} label={watchName} className="w-full max-w-sm" />
          )}
          <figcaption className="absolute bottom-3 left-4 text-[0.65rem] text-muted-foreground">
            {watch.imageUrl ? (watch.imageCredit ?? "") : "Illustration — not a product photograph"}
          </figcaption>
        </figure>

        <div className="flex flex-col">
          <div className="eyebrow">{watch.brandName} · {watch.collection}</div>
          <h1 className="mt-2 font-serif text-4xl leading-tight tracking-tight">{watch.model}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
            <span className="font-mono text-muted-foreground">Ref. {watch.reference}</span>
            {watch.verificationStatus === "verified" ? (
              <a href={watch.verificationSource ?? undefined} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs text-positive hover:underline">
                <BadgeCheck className="size-3.5" /> Reference verified with manufacturer
              </a>
            ) : (
              <span className="inline-flex items-center gap-1 text-xs text-muted-foreground" title="The reference has not yet been checked against the manufacturer's website.">
                <CircleQuestionMark className="size-3.5" /> Reference not yet verified
              </span>
            )}
          </div>
          {watch.variant && <p className="mt-3 text-sm text-muted-foreground">{watch.variant}</p>}

          <dl className="mt-8 grid grid-cols-2 gap-px border bg-border sm:grid-cols-3">
            {[
              { k: "Lowest current ask", v: formatMoney(summary.lowestPrice), d: summary.activeListings ? `${summary.activeListings} active listing${summary.activeListings === 1 ? "" : "s"}` : "No active listings", accent: true },
              { k: "Median asking price", v: formatMoney(summary.medianPrice), d: "Across active listings" },
              { k: "Lowest observed", v: formatMoney(summary.observedLow), d: summary.observedLowAt ? `on ${formatDate(summary.observedLowAt)}` : "No history yet" },
              { k: "Official retail", v: msrpVerified ? formatMoney(watch.officialMsrp, watch.msrpCurrency) : "—", d: msrpVerified ? `Manufacturer US price, checked ${formatDate(watch.msrpVerifiedAt)}` : "Not verified" },
              { k: "30-day change", v: <PriceDelta pct={summary.change30dPct} className="text-base" />, d: "Daily lowest ask" },
              { k: "Last updated", v: <FreshnessLabel freshness={scored[0]?.listing.freshness ?? "unavailable"} className="text-sm text-foreground" />, d: summary.lastCheckedAt ? formatDateTime(summary.lastCheckedAt) : "Never checked" },
            ].map((s) => (
              <div key={s.k} className="bg-background px-4 py-3.5">
                <dt className="eyebrow">{s.k}</dt>
                <dd className={`tnum mt-1.5 font-serif text-2xl leading-none ${s.accent ? "text-gold" : ""}`}>
                  {s.v}
                  {demo && s.accent && summary.lowestPrice !== null && <DemoTag />}
                </dd>
                <dd className="mt-1.5 text-[0.7rem] text-muted-foreground">{s.d}</dd>
              </div>
            ))}
          </dl>

          <div className="mt-8">
            <WatchActions
              watchId={watch.id}
              watchSlug={watch.slug}
              watchName={watchName}
              lowestPrice={summary.lowestPrice}
              signedIn={Boolean(user)}
              authAvailable={isSupabaseConfigured()}
              watchlists={lists.map((l) => ({ id: l.id, name: l.name }))}
            />
          </div>
        </div>
      </div>

      <Section title="Price history" description="Observed asking prices for this exact reference only. Other dial colours, sizes and movements are tracked separately.">
        {history.length === 0 ? (
          <EmptyState title="No price history yet" description="History starts when ChronoSniper first observes a listing for this reference. Nothing is back-filled or estimated." />
        ) : (
          <PriceHistoryChart segments={segments} nowIso={view.now.toISOString()} demo={demo} />
        )}
      </Section>

      <Section
        title="Retailer comparison"
        description={
          <>
            Sorted by estimated total.{" "}
            {user?.estimatedTaxRate != null ? `Tax estimated at your ${user.estimatedTaxRate}% rate where the retailer collects it.` : <>Set a sales-tax rate in <Link href="/settings" className="underline underline-offset-2">Settings</Link> to estimate tax.</>}{" "}
            Some links are affiliate links; ChronoSniper may earn a commission at no cost to you, and it never affects deal scores.
          </>
        }
      >
        {scored.length === 0 ? (
          <EmptyState title="No current listings" description="No in-stock listings for this reference from connected sources. Create a back-in-stock or new-listing alert to hear when one appears." />
        ) : (
          <ListingsTable rows={scored} taxRate={user?.estimatedTaxRate ?? null} now={view.now} demo={demo} />
        )}
      </Section>

      <Section title="Specifications" description={watch.verificationSource ? <>Source: <a href={watch.verificationSource} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">manufacturer page</a>. Values not confirmed by a source are left blank.</> : "Values not confirmed by a source are left blank."}>
        <SpecsTable watch={watch} />
      </Section>
    </div>
  );
}
