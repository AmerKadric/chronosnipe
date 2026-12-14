import type { Metadata } from "next";
import Link from "next/link";
import { z } from "zod";
import { DealPill } from "@/components/common/deal-pill";
import { FreshnessLabel } from "@/components/common/data-status";
import { EmptyState } from "@/components/common/empty-state";
import { PageHeader } from "@/components/common/page-header";
import { WatchLink } from "@/components/common/watch-link";
import { Field, NativeSelect } from "@/components/forms/fields";
import { buttonVariants } from "@/components/ui/button";
import { formatMoney } from "@/lib/format";
import { getMarketView } from "@/lib/market/view";
import { DEAL_CLASS_LABEL } from "@/lib/scoring/deal-score";
import { segmentOf, SEGMENT_LABEL } from "@/lib/pricing/stats";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Live deals" };

const schema = z.object({
  min: z.enum(["exceptional", "strong", "fair", "all"]).default("strong").catch("strong"),
  segment: z.enum(["all", "new_authorized", "new_grey", "pre_owned"]).default("all").catch("all"),
  brand: z.string().max(40).optional().catch(undefined),
  confidence: z.enum(["any", "high"]).default("any").catch("any"),
  sort: z.enum(["score", "price", "savings", "newest"]).default("score").catch("score"),
});
const RANK = { exceptional: 4, strong: 3, fair: 2, average: 1, above_market: 0 } as const;

export default async function DealsPage({ searchParams }: PageProps<"/deals">) {
  const [view, sp] = await Promise.all([getMarketView(), searchParams]);
  const f = schema.parse(sp);
  const minRank = f.min === "all" ? -1 : RANK[f.min];
  const rows = view.scored
    .filter((s) => s.deal.classification !== null && RANK[s.deal.classification] >= minRank)
    .filter((s) => f.segment === "all" || segmentOf(s.listing.condition, s.listing.retailer.sellerType) === f.segment)
    .filter((s) => !f.brand || s.watch.brandSlug === f.brand)
    .filter((s) => f.confidence === "any" || s.deal.confidence === "high")
    .map((s) => ({ ...s, savings: s.deal.currentMedian !== null ? s.deal.currentMedian - (s.listing.price + (s.listing.shippingCost ?? s.listing.retailer.defaultShipping ?? 0)) : null }))
    .sort((a, b) =>
      f.sort === "price" ? a.listing.price - b.listing.price
      : f.sort === "savings" ? (b.savings ?? -Infinity) - (a.savings ?? -Infinity)
      : f.sort === "newest" ? b.listing.firstSeenAt.localeCompare(a.listing.firstSeenAt)
      : (b.deal.score ?? 0) - (a.deal.score ?? 0));
  const unscored = view.scored.filter((s) => s.deal.score === null).length;
  const brands = [...new Map(view.watches.map((w) => [w.brandSlug, w.brandName])).entries()].sort((a, b) => a[1].localeCompare(b[1]));

  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow="Deal intelligence"
        title="Live deals"
        description="Each listing is compared only with listings in the same segment: new from authorized dealers, new grey market, or pre-owned. MSRP discounts are never treated as evidence of a good deal."
      />

      <form method="get" className="grid grid-cols-2 items-end gap-3 border-b pb-5 sm:grid-cols-3 lg:grid-cols-6">
        <Field label="Minimum rating" htmlFor="d-min">
          <NativeSelect id="d-min" name="min" defaultValue={f.min}>
            <option value="exceptional">Exceptional</option>
            <option value="strong">Strong or better</option>
            <option value="fair">Fair or better</option>
            <option value="all">All scored</option>
          </NativeSelect>
        </Field>
        <Field label="Segment" htmlFor="d-seg">
          <NativeSelect id="d-seg" name="segment" defaultValue={f.segment}>
            <option value="all">All segments</option>
            {(["new_authorized", "new_grey", "pre_owned"] as const).map((s) => <option key={s} value={s}>{SEGMENT_LABEL[s]}</option>)}
          </NativeSelect>
        </Field>
        <Field label="Brand" htmlFor="d-brand">
          <NativeSelect id="d-brand" name="brand" defaultValue={f.brand ?? ""}>
            <option value="">All brands</option>
            {brands.map(([slug, name]) => <option key={slug} value={slug}>{name}</option>)}
          </NativeSelect>
        </Field>
        <Field label="Confidence" htmlFor="d-conf">
          <NativeSelect id="d-conf" name="confidence" defaultValue={f.confidence}>
            <option value="any">Medium or high</option>
            <option value="high">High only</option>
          </NativeSelect>
        </Field>
        <Field label="Sort" htmlFor="d-sort">
          <NativeSelect id="d-sort" name="sort" defaultValue={f.sort}>
            <option value="score">Score</option>
            <option value="savings">Savings vs. median</option>
            <option value="price">Price</option>
            <option value="newest">Newest</option>
          </NativeSelect>
        </Field>
        <div className="flex gap-2">
          <button type="submit" className={cn(buttonVariants(), "flex-1")}>Apply</button>
          <Link href="/deals" className={cn(buttonVariants({ variant: "ghost" }))}>Reset</Link>
        </div>
      </form>

      {rows.length === 0 ? (
        <EmptyState title="No deals match" description="Try a lower minimum rating or another segment." />
      ) : (
        <ul className="divide-y border-y">
          {rows.map(({ listing, watch, deal, savings }) => (
            <li key={listing.id} className="grid gap-3 py-4 sm:grid-cols-[minmax(0,1fr)_auto] xl:grid-cols-[minmax(0,2.2fr)_minmax(0,1.3fr)_auto_minmax(0,2.5fr)] xl:items-center xl:gap-6">
              <WatchLink watch={watch} />
              <div className="text-sm">
                <div>{listing.retailer.name}</div>
                <div className="text-xs text-muted-foreground">{SEGMENT_LABEL[deal.segment]} · <FreshnessLabel freshness={listing.freshness} checkedAt={listing.lastCheckedAt} /></div>
              </div>
              <div className="text-right xl:w-28">
                <div className="tnum">{formatMoney(listing.price, listing.currency)}</div>
                {savings !== null && savings > 0 && <div className="tnum text-xs text-positive">{formatMoney(savings)} under median</div>}
              </div>
              <div className="flex items-start gap-3">
                <DealPill score={deal.score} classification={deal.classification} confidence={deal.confidence} />
                <p className="text-xs leading-relaxed text-muted-foreground">{deal.components.filter((c) => c.available && (c.key === "vsCurrent" || c.key === "vsHistory")).map((c) => c.detail).join(" ")}</p>
              </div>
            </li>
          ))}
        </ul>
      )}

      <details className="border p-5 text-sm">
        <summary className="cursor-pointer font-medium">How deal scores work</summary>
        <div className="mt-4 grid gap-6 text-muted-foreground md:grid-cols-2">
          <div className="space-y-2 leading-relaxed">
            <p>Scores run from 0 to 100 and combine: price versus current comparable listings (35), price versus the last 90 days of observed asking prices (25), seller reliability (10), warranty (10), listing freshness (10), shipping (5) and condition (5).</p>
            <p>Price comparisons need at least 3 other current listings, or 5 observations across 3 days. Without either, a listing is shown as <em>Not scored</em> ({unscored} right now). With only one of the two, confidence is <em>medium</em> and the score is rescaled over the available factors.</p>
          </div>
          <dl className="grid grid-cols-2 gap-x-6 gap-y-1.5 self-start">
            {(["exceptional", "strong", "fair", "average", "above_market"] as const).map((c, i) => (
              <div key={c} className="contents">
                <dt className="text-foreground">{DEAL_CLASS_LABEL[c]}</dt>
                <dd className="tnum">{["85–100", "72–84", "58–71", "45–57", "below 45"][i]}</dd>
              </div>
            ))}
          </dl>
        </div>
      </details>
    </div>
  );
}
