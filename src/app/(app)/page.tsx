import Link from "next/link";
import { ArrowRight, Gavel } from "lucide-react";
import { DealPill } from "@/components/common/deal-pill";
import { DemoTag, FreshnessLabel } from "@/components/common/data-status";
import { EmptyState } from "@/components/common/empty-state";
import { PageHeader, Section } from "@/components/common/page-header";
import { PriceDelta } from "@/components/common/price-delta";
import { Stat, StatRow } from "@/components/common/stat";
import { WatchLink } from "@/components/common/watch-link";
import { getSessionUser } from "@/lib/auth/session";
import { isSupabaseConfigured } from "@/lib/env";
import { formatMoney, formatRelative } from "@/lib/format";
import { brandTrends, recentPriceChanges } from "@/lib/market/analytics";
import { getMarketView } from "@/lib/market/view";
import { getPopularity, getWatchlists } from "@/lib/user/data";

export default async function OverviewPage() {
  const [view, user] = await Promise.all([getMarketView(), getSessionUser()]);
  const demo = view.mode === "demo";
  const strongDeals = view.scored.filter((s) => s.deal.classification === "exceptional" || s.deal.classification === "strong");
  const monitoredRetailers = new Set(view.listings.map((l) => l.retailerId)).size;
  const changes = recentPriceChanges(view.watches, view.idx, 8);
  const newestDeals = [...strongDeals].sort((a, b) => b.listing.firstSeenAt.localeCompare(a.listing.firstSeenAt)).slice(0, 6);
  const auctions = view.listings
    .filter((l) => l.auctionEndsAt && new Date(l.auctionEndsAt) > view.now)
    .sort((a, b) => a.auctionEndsAt!.localeCompare(b.auctionEndsAt!))
    .slice(0, 5);

  // Watchlist performance (signed-in users only).
  const watchlist = user ? await getWatchlists(user.id) : null;
  const wlRows = (watchlist?.items ?? [])
    .map((i) => ({ item: i, watch: view.watchById.get(i.watchId), summary: view.summaries.get(i.watchId) }))
    .filter((r) => r.watch);
  const potentialSavings = wlRows.reduce((sum, r) => {
    const s = r.summary;
    return s?.medianPrice && s.lowestPrice ? sum + Math.max(0, s.medianPrice - s.lowestPrice) : sum;
  }, 0);

  // Popular: by watchlist saves when available, otherwise by listing activity (labeled).
  const saves = await getPopularity();
  const popular = saves.length
    ? { label: "Most saved to watchlists", rows: saves.map((s) => ({ watch: view.watchById.get(s.watchId), metric: `${s.saves} saves` })) }
    : {
        label: "Most actively listed",
        rows: [...view.watches]
          .sort((a, b) => (view.summaries.get(b.id)?.activeListings ?? 0) - (view.summaries.get(a.id)?.activeListings ?? 0))
          .slice(0, 6)
          .map((w) => ({ watch: w, metric: `${view.summaries.get(w.id)?.activeListings ?? 0} listings` })),
      };

  // Market updates: plain-language observations derived from the data.
  const trends = brandTrends(view.watches, view.idx, 6, view.now);
  const updates: string[] = [];
  const movers = view.watches
    .map((w) => ({ w, c: view.summaries.get(w.id)?.change30dPct ?? null }))
    .filter((x): x is { w: typeof x.w; c: number } => x.c !== null)
    .sort((a, b) => a.c - b.c);
  if (movers[0] && movers[0].c < 0) updates.push(`${movers[0].w.brandName} ${movers[0].w.model} saw the largest 30-day decline in lowest observed asking price (${movers[0].c.toFixed(1)}%).`);
  const up = movers.at(-1);
  if (up && up.c > 0) updates.push(`${up.w.brandName} ${up.w.model} asking prices rose ${up.c.toFixed(1)}% over 30 days.`);
  for (const [brand, s] of Object.entries(trends.series).slice(0, 3)) {
    const vals = Object.values(s).filter((v): v is number => v !== null);
    if (vals.length >= 2) {
      const d = vals.at(-1)! - vals[0];
      updates.push(`${brand} asking-price index ${d <= 0 ? "down" : "up"} ${Math.abs(d).toFixed(1)} points over ${vals.length} months.`);
    }
  }

  return (
    <div className="space-y-10">
      <PageHeader
        eyebrow="Overview"
        title={user?.displayName ? `Good to see you, ${user.displayName}.` : "The market, at a glance."}
        description={demo ? "Figures below are computed from the demonstration dataset." : "Figures below are computed from listings ChronoSniper has observed. Asking prices only — not completed sales."}
      />

      {view.loadError && <p role="alert" className="border border-negative/40 px-4 py-3 text-sm text-negative">{view.loadError}</p>}

      <StatRow>
        <Stat label="Monitored watches" value={view.watches.length} hint="Catalog references tracked" />
        <Stat label="Active deals" value={<>{strongDeals.length}<DemoTag show={demo} /></>} hint="Scored Strong or Exceptional" accent />
        <Stat label="Retailers monitored" value={<>{monitoredRetailers}<DemoTag show={demo} /></>} hint="With at least one listing" />
        <Stat
          label="Watchlist potential savings"
          value={user ? formatMoney(potentialSavings) : "—"}
          hint={user ? "Median ask minus lowest ask, summed" : isSupabaseConfigured() ? <Link className="underline underline-offset-2" href="/login?next=/">Sign in to track</Link> : "Requires accounts (Supabase)"}
        />
      </StatRow>

      <div className="grid gap-10 xl:grid-cols-[1.6fr_1fr]">
        <Section title="Recently discovered deals" description="Newest listings scored Strong or Exceptional against comparable listings." action={<Link href="/deals" className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">All deals <ArrowRight className="size-3" /></Link>}>
          {newestDeals.length === 0 ? (
            <EmptyState title="No qualifying deals right now" description="Deals appear when a listing is meaningfully below comparable listings and enough data exists to score it." />
          ) : (
            <ul className="divide-y border-y">
              {newestDeals.map(({ listing, watch, deal }) => (
                <li key={listing.id} className="flex items-center gap-4 py-3">
                  <div className="min-w-0 flex-1"><WatchLink watch={watch} /></div>
                  <div className="hidden text-xs text-muted-foreground sm:block">{listing.retailer.name}</div>
                  <div className="tnum w-20 text-right text-sm">{formatMoney(listing.price, listing.currency)}</div>
                  <DealPill score={deal.score} classification={deal.classification} confidence={deal.confidence} />
                </li>
              ))}
            </ul>
          )}
        </Section>

        <Section title="Latest market updates" description="Generated from observed asking prices.">
          {updates.length === 0 ? (
            <p className="text-sm text-muted-foreground">Not enough history yet to describe market movement.</p>
          ) : (
            <ul className="space-y-3 border-l pl-4">
              {updates.map((u) => <li key={u} className="text-sm leading-relaxed text-foreground/85">{u}{demo && <DemoTag />}</li>)}
            </ul>
          )}
        </Section>
      </div>

      <div className="grid gap-10 xl:grid-cols-2">
        <Section title="Recent price changes" description="Latest change per listing.">
          {changes.length === 0 ? (
            <EmptyState title="No price changes observed yet" />
          ) : (
            <ul className="divide-y border-y">
              {changes.map((c) => (
                <li key={c.listing.id} className="flex items-center gap-3 py-2.5">
                  <div className="min-w-0 flex-1"><WatchLink watch={c.watch} showThumb={false} /></div>
                  <span className="tnum text-xs text-muted-foreground line-through">{formatMoney(c.from)}</span>
                  <span className="tnum w-16 text-right text-sm">{formatMoney(c.to)}</span>
                  <PriceDelta pct={c.pct} className="w-16 justify-end" />
                  <span className="hidden w-24 text-right text-xs text-muted-foreground sm:block">{formatRelative(c.at, view.now)}</span>
                </li>
              ))}
            </ul>
          )}
        </Section>

        <Section title={popular.label} description={saves.length ? "Distinct users with the watch on a watchlist." : "By current listing count."}>
          <ul className="divide-y border-y">
            {popular.rows.filter((r) => r.watch).map(({ watch, metric }) => (
              <li key={watch!.id} className="flex items-center justify-between gap-3 py-2.5">
                <WatchLink watch={watch!} showThumb={false} />
                <span className="tnum text-xs text-muted-foreground">{metric}</span>
              </li>
            ))}
          </ul>
        </Section>
      </div>

      <div className="grid gap-10 xl:grid-cols-2">
        <Section title="Watchlist performance" description="Lowest current ask versus the price when you saved it." action={<Link href="/watchlist" className="text-xs text-muted-foreground hover:text-foreground">Open watchlist</Link>}>
          {!user ? (
            <EmptyState title="Track watches you want" description={isSupabaseConfigured() ? "Sign in to save watches, set target prices and see how they move." : "Watchlists need accounts. Configure Supabase to enable sign-in (see README)."} action={isSupabaseConfigured() ? <Link href="/login?next=/watchlist" className="text-sm underline underline-offset-4">Sign in</Link> : undefined} />
          ) : wlRows.length === 0 ? (
            <EmptyState title="Your watchlist is empty" description="Save a watch from its page to start tracking it." action={<Link href="/watches" className="text-sm underline underline-offset-4">Explore watches</Link>} />
          ) : (
            <ul className="divide-y border-y">
              {wlRows.slice(0, 6).map(({ item, watch, summary }) => {
                const pct = item.priceWhenAdded && summary?.lowestPrice ? ((summary.lowestPrice - item.priceWhenAdded) / item.priceWhenAdded) * 100 : null;
                return (
                  <li key={item.id} className="flex items-center gap-3 py-2.5">
                    <div className="min-w-0 flex-1"><WatchLink watch={watch!} showThumb={false} /></div>
                    <span className="tnum text-sm">{formatMoney(summary?.lowestPrice ?? null)}</span>
                    <PriceDelta pct={pct === null ? null : Math.round(pct * 10) / 10} label="Since saved" className="w-16 justify-end" />
                  </li>
                );
              })}
            </ul>
          )}
        </Section>

        <Section title="Upcoming auction endings" description="Where the source provides auction end times.">
          {auctions.length === 0 ? (
            <EmptyState icon={<Gavel className="size-5" />} title="No tracked auctions ending soon" description="Auction timing is available from providers that expose it (e.g. eBay)." />
          ) : (
            <ul className="divide-y border-y">
              {auctions.map((l) => {
                const w = view.watchById.get(l.watchId!)!;
                return (
                  <li key={l.id} className="flex items-center gap-3 py-2.5">
                    <div className="min-w-0 flex-1"><WatchLink watch={w} showThumb={false} /></div>
                    <span className="tnum text-sm">{formatMoney(l.price, l.currency)}</span>
                    <span className="w-28 text-right text-xs text-gold">ends {formatRelative(l.auctionEndsAt, view.now)}</span>
                  </li>
                );
              })}
            </ul>
          )}
          {auctions[0] && <FreshnessLabel className="mt-2" freshness={auctions[0].freshness} checkedAt={auctions[0].lastCheckedAt} />}
        </Section>
      </div>
    </div>
  );
}
