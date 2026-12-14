import type { Metadata } from "next";
import { DemoTag } from "@/components/common/data-status";
import { DealPill } from "@/components/common/deal-pill";
import { EmptyState } from "@/components/common/empty-state";
import { PageHeader, Section } from "@/components/common/page-header";
import { PriceDelta } from "@/components/common/price-delta";
import { Stat, StatRow } from "@/components/common/stat";
import { WatchLink } from "@/components/common/watch-link";
import { BrandTrends } from "@/components/market/brand-trends";
import { formatDate, formatMoney, formatPct } from "@/lib/format";
import { brandTrends, movementByPriceBand, priceDistributionByBrand, recentPriceChanges, retailerPricePosition } from "@/lib/market/analytics";
import { getMarketView } from "@/lib/market/view";
import { median } from "@/lib/pricing/stats";

export const metadata: Metadata = { title: "Market intelligence" };

export default async function MarketPage() {
  const view = await getMarketView();
  const demo = view.mode === "demo";
  const { watches, idx, summaries, now } = view;

  const trends = brandTrends(watches, idx, 12, now);
  const trendList = Object.entries(trends.series).map(([brand, s]) => ({ brand, points: trends.months.map((m) => ({ month: m, index: s[m] })) }));
  const distribution = priceDistributionByBrand(watches, idx);
  const retailers = retailerPricePosition(watches, idx);
  const bands = movementByPriceBand(watches, idx, summaries);
  const changes = recentPriceChanges(watches, idx, 8);

  const withSummary = watches.map((w) => ({ watch: w, s: summaries.get(w.id)! }));
  const decreases = withSummary.filter((x) => x.s.change30dPct !== null && x.s.change30dPct < 0).sort((a, b) => a.s.change30dPct! - b.s.change30dPct!).slice(0, 6);
  const mostListed = [...withSummary].filter((x) => x.s.activeListings > 0).sort((a, b) => b.s.activeListings - a.s.activeListings).slice(0, 6);
  // "Most discounted" = furthest below comparable asks in the same segment (never vs. MSRP):
  // current comparable listings when there are enough, otherwise 90-day observed asks.
  const discounted = view.scored
    .flatMap((s) => {
      const cur = s.deal.components.find((c) => c.key === "vsCurrent")?.available ? s.deal.currentMedian : null;
      const hist = s.deal.components.find((c) => c.key === "vsHistory")?.available ? s.deal.historicalMedian : null;
      if (cur !== null) {
        const landed = s.listing.price + (s.listing.shippingCost ?? s.listing.retailer.defaultShipping ?? 0);
        return [{ ...s, below: (cur - landed) / cur, basis: `vs. ${s.deal.comparableCount} current listings` }];
      }
      if (hist !== null) return [{ ...s, below: (hist - s.listing.price) / hist, basis: `vs. ${s.deal.historyCount} asks, last 90 days` }];
      return [];
    })
    .filter((s) => s.below > 0)
    .sort((a, b) => b.below - a.below)
    .slice(0, 6);

  const active = view.listings.filter((l) => l.availability !== "out_of_stock");
  const changes30 = withSummary.map((x) => x.s.change30dPct).filter((c): c is number => c !== null);
  const medianMove = median(changes30);
  const maxPrice = Math.max(1, ...distribution.map((d) => d.max));
  const maxAbsRetail = Math.max(1, ...retailers.map((r) => Math.abs(r.avgVsMedianPct)));

  return (
    <div className="space-y-12">
      <PageHeader
        eyebrow="Market intelligence"
        title="What asking prices are doing"
        description="Everything on this page is built from asking prices observed at retailers and marketplaces. Asking prices are not completed sales; sold-price data is only shown where a licensed source provides it, and none is connected yet."
      />

      <StatRow>
        <Stat label="Active listings" value={<>{active.length}<DemoTag show={demo} /></>} hint={`${watches.length} references tracked`} />
        <Stat label="Median 30-day move" value={medianMove === null ? "—" : formatPct(medianMove, { sign: true })} hint={`across ${changes30.length} references with enough history`} />
        <Stat label="References falling" value={changes30.filter((c) => c < 0).length} hint="lower median ask than 30 days ago" />
        <Stat label="References rising" value={changes30.filter((c) => c > 0).length} hint="higher median ask than 30 days ago" />
      </StatRow>

      <Section title="Brand asking-price index" description="Per reference, the monthly median of daily lowest asks, indexed to its first observed month (=100) and then averaged across the brand. Only brands with at least two months of data are shown.">
        {trendList.length ? <BrandTrends trends={trendList} /> : <EmptyState title="Not enough history yet" description="Brand trends appear once two or more months of observations exist." />}
      </Section>

      <div className="grid gap-12 lg:grid-cols-2">
        <Section title="Furthest below comparable asks" description="Gap to the median ask for the same reference and segment: other current listings (shipping included) when there are at least three, otherwise asks observed over the last 90 days. MSRP is not used.">
          {discounted.length === 0 ? <EmptyState title="Nothing below comparable asks" /> : (
            <ul className="divide-y border-y">
              {discounted.map((d) => (
                <li key={d.listing.id} className="flex items-center justify-between gap-4 py-3">
                  <div className="min-w-0"><WatchLink watch={d.watch} /><p className="mt-1 truncate pl-[52px] text-xs text-muted-foreground">{d.listing.retailer.name} · {d.basis}</p></div>
                  <div className="text-right">
                    <div className="tnum text-sm">{formatMoney(d.listing.price)}</div>
                    <div className="tnum text-xs whitespace-nowrap text-positive">{formatPct(d.below * 100)} below</div>
                  </div>
                  <DealPill score={d.deal.score} classification={d.deal.classification} confidence={d.deal.confidence} className="hidden xl:inline-flex" />
                </li>
              ))}
            </ul>
          )}
        </Section>

        <Section title="Largest 30-day decreases" description="Change in each reference’s median asking price over 30 days.">
          {decreases.length === 0 ? <EmptyState title="No decreases in the last 30 days" /> : (
            <ul className="divide-y border-y">
              {decreases.map(({ watch, s }) => (
                <li key={watch.id} className="flex items-center justify-between gap-4 py-3">
                  <WatchLink watch={watch} />
                  <div className="text-right">
                    <div className="tnum text-sm">{formatMoney(s.medianPrice)}</div>
                    <PriceDelta pct={s.change30dPct} label="30-day change" />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>

      <Section title="Asking-price spread by brand" description="Bar spans the 25th to 75th percentile of current asks; the tick marks the median; whiskers show the full range.">
        {distribution.length === 0 ? <EmptyState title="No current listings" /> : (
          <div className="space-y-2.5">
            {distribution.map((d) => (
              <div key={d.brand} className="grid grid-cols-[7rem_1fr_9rem] items-center gap-4 text-sm" aria-label={`${d.brand}: median ${formatMoney(d.median)}, middle half ${formatMoney(d.p25)} to ${formatMoney(d.p75)}`}>
                <span className="truncate">{d.brand}</span>
                <div className="relative h-5" aria-hidden>
                  <div className="absolute top-1/2 h-px bg-muted-foreground/40" style={{ left: `${(d.min / maxPrice) * 100}%`, width: `${((d.max - d.min) / maxPrice) * 100}%` }} />
                  <div className="absolute inset-y-0.5 rounded-[2px] bg-gold/25" style={{ left: `${(d.p25 / maxPrice) * 100}%`, width: `${Math.max(0.6, ((d.p75 - d.p25) / maxPrice) * 100)}%` }} />
                  <div className="absolute inset-y-0 w-0.5 bg-gold" style={{ left: `${(d.median / maxPrice) * 100}%` }} />
                </div>
                <span className="tnum text-right text-xs text-muted-foreground">{formatMoney(d.median)} · {d.count} listings</span>
              </div>
            ))}
          </div>
        )}
      </Section>

      <div className="grid gap-12 lg:grid-cols-2">
        <Section title="Retailer price position" description="Average gap between a retailer’s asks and the median ask for the same reference and segment. Negative means cheaper than typical.">
          {retailers.length === 0 ? <EmptyState title="Not enough overlapping listings" /> : (
            <div className="space-y-2">
              {retailers.map((r) => (
                <div key={r.retailerId} className="grid grid-cols-[minmax(0,10rem)_1fr_4.5rem] items-center gap-3 text-sm">
                  <span className="truncate">{r.retailer}</span>
                  <div className="relative h-4" aria-hidden>
                    <div className="absolute inset-y-0 left-1/2 w-px bg-border" />
                    <div
                      className={`absolute inset-y-0.5 rounded-[2px] ${r.avgVsMedianPct < 0 ? "bg-positive/60" : "bg-negative/60"}`}
                      style={r.avgVsMedianPct < 0 ? { right: "50%", width: `${(Math.abs(r.avgVsMedianPct) / maxAbsRetail) * 50}%` } : { left: "50%", width: `${(r.avgVsMedianPct / maxAbsRetail) * 50}%` }}
                    />
                  </div>
                  <span className="tnum text-right text-xs">{formatPct(r.avgVsMedianPct, { sign: true })}<span className="sr-only"> across {r.samples} listings</span></span>
                </div>
              ))}
            </div>
          )}
        </Section>

        <Section title="Movement by price band" description="Median 30-day change in median ask, grouped by each reference’s current median.">
          <table className="w-full text-sm">
            <thead><tr className="border-b text-left text-xs text-muted-foreground"><th className="py-2 font-normal">Band</th><th className="py-2 text-right font-normal">References</th><th className="py-2 text-right font-normal">Median 30-day change</th></tr></thead>
            <tbody>
              {bands.map((b) => (
                <tr key={b.band} className="border-b">
                  <td className="py-2.5">{b.band}</td>
                  <td className="tnum py-2.5 text-right">{b.watches}</td>
                  <td className="py-2.5 text-right">{b.medianChange30dPct === null ? <span className="text-xs text-muted-foreground">Not enough data</span> : <PriceDelta pct={b.medianChange30dPct} />}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Section>
      </div>

      <div className="grid gap-12 lg:grid-cols-2">
        <Section title="Most listed" description="References with the most current listings.">
          <ul className="divide-y border-y">
            {mostListed.map(({ watch, s }) => (
              <li key={watch.id} className="flex items-center justify-between gap-4 py-3">
                <WatchLink watch={watch} />
                <span className="tnum text-sm">{s.activeListings} <span className="text-xs text-muted-foreground">listings</span></span>
              </li>
            ))}
          </ul>
        </Section>
        <Section title="Recent price changes" description="The latest observed change for individual listings.">
          {changes.length === 0 ? <EmptyState title="No changes observed yet" /> : (
            <ul className="divide-y border-y">
              {changes.map((c) => (
                <li key={c.listing.id} className="flex items-center justify-between gap-4 py-3">
                  <div className="min-w-0"><WatchLink watch={c.watch} /><p className="mt-1 truncate pl-[52px] text-xs text-muted-foreground">{c.listing.retailer.name} · {formatDate(c.at)}</p></div>
                  <div className="text-right">
                    <div className="tnum text-sm"><span className="text-muted-foreground line-through">{formatMoney(c.from)}</span> {formatMoney(c.to)}</div>
                    <PriceDelta pct={c.pct} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>
    </div>
  );
}
