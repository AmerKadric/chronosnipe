import Link from "next/link";
import { DealPill } from "@/components/common/deal-pill";
import { DemoTag } from "@/components/common/data-status";
import { PriceDelta } from "@/components/common/price-delta";
import { WatchFace } from "@/components/common/watch-face";
import { WatchLink } from "@/components/common/watch-link";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { ExploreRow } from "@/lib/market/explore";
import type { ScoredListing } from "@/lib/market/analytics";
import { formatMoney, formatNumber, humanize } from "@/lib/format";

export function ResultsGrid({ rows, bestDeal, demo }: { rows: ExploreRow[]; bestDeal: Map<string, ScoredListing>; demo: boolean }) {
  return (
    <ul className="grid gap-px border bg-border sm:grid-cols-2 xl:grid-cols-3">
      {rows.map((r) => {
        const deal = bestDeal.get(r.watch.id)?.deal;
        return (
          <li key={r.watch.id} className="group relative flex flex-col bg-background p-5 transition-colors hover:bg-surface">
            <div className="mb-4 flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="eyebrow">{r.watch.brandName}</div>
                <h3 className="mt-1 truncate font-serif text-lg leading-snug">
                  <Link href={`/watches/${r.watch.slug}`} className="after:absolute after:inset-0 focus-visible:outline-none group-focus-within:text-gold">{r.watch.model}</Link>
                </h3>
                <div className="font-mono text-[0.7rem] text-muted-foreground">{r.watch.reference}</div>
              </div>
              {deal && <DealPill score={deal.score} classification={deal.classification} confidence={deal.confidence} />}
            </div>
            <div className="mx-auto my-2 w-32 transition-transform duration-500 group-hover:scale-[1.03]">
              {r.watch.imageUrl ? (
                // eslint-disable-next-line @next/next/no-img-element -- licensed remote image
                <img src={r.watch.imageUrl} alt="" className="aspect-square w-full object-contain" />
              ) : (
                <WatchFace dialColor={r.watch.dialColor} chrono={r.watch.specs?.complications.includes("Chronograph")} label={`${r.watch.brandName} ${r.watch.model}`} />
              )}
            </div>
            <dl className="mt-auto grid grid-cols-3 gap-2 border-t pt-3 text-xs">
              <div>
                <dt className="text-muted-foreground">From</dt>
                <dd className="tnum mt-0.5 text-[0.95rem] text-foreground">{formatMoney(r.bestPrice)}{demo && r.bestPrice !== null && <DemoTag />}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">30 days</dt>
                <dd className="mt-1"><PriceDelta pct={r.summary.change30dPct} /></dd>
              </div>
              <div className="text-right">
                <dt className="text-muted-foreground">Listings</dt>
                <dd className="tnum mt-0.5 text-[0.95rem]">{r.matchingListings}</dd>
              </div>
            </dl>
          </li>
        );
      })}
    </ul>
  );
}

export function ResultsTable({ rows, bestDeal }: { rows: ExploreRow[]; bestDeal: Map<string, ScoredListing> }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Watch</TableHead>
          <TableHead className="hidden md:table-cell">Movement</TableHead>
          <TableHead className="hidden md:table-cell text-right">Case</TableHead>
          <TableHead className="hidden lg:table-cell">Dial</TableHead>
          <TableHead className="text-right">Lowest ask</TableHead>
          <TableHead className="hidden sm:table-cell text-right">vs. median</TableHead>
          <TableHead className="text-right">30d</TableHead>
          <TableHead className="hidden sm:table-cell text-right">Listings</TableHead>
          <TableHead className="hidden xl:table-cell">Best deal</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((r) => {
          const deal = bestDeal.get(r.watch.id)?.deal;
          return (
            <TableRow key={r.watch.id}>
              <TableCell className="max-w-72"><WatchLink watch={r.watch} /></TableCell>
              <TableCell className="hidden md:table-cell text-muted-foreground">{r.watch.movementType ? humanize(r.watch.movementType) : "—"}</TableCell>
              <TableCell className="hidden md:table-cell tnum text-right text-muted-foreground">{formatNumber(r.watch.caseDiameterMm, "mm")}</TableCell>
              <TableCell className="hidden lg:table-cell text-muted-foreground">{r.watch.dialColor ?? "—"}</TableCell>
              <TableCell className="tnum text-right">{formatMoney(r.bestPrice)}</TableCell>
              <TableCell className="hidden sm:table-cell tnum text-right text-muted-foreground">{r.discountVsMedian === null ? "—" : `${r.discountVsMedian > 0 ? "−" : "+"}${Math.abs(r.discountVsMedian).toFixed(1)}%`}</TableCell>
              <TableCell className="text-right"><PriceDelta pct={r.summary.change30dPct} /></TableCell>
              <TableCell className="hidden sm:table-cell tnum text-right">{r.matchingListings}</TableCell>
              <TableCell className="hidden xl:table-cell">{deal ? <DealPill score={deal.score} classification={deal.classification} confidence={deal.confidence} /> : "—"}</TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}

export function Pagination({ page, pages, hrefFor }: { page: number; pages: number; hrefFor: (p: number) => string }) {
  if (pages <= 1) return null;
  return (
    <nav aria-label="Pagination" className="flex items-center justify-between border-t pt-4 text-sm">
      {page > 1 ? <Link href={hrefFor(page - 1)} className="text-muted-foreground hover:text-foreground">← Previous</Link> : <span />}
      <span className="tnum text-muted-foreground">Page {page} of {pages}</span>
      {page < pages ? <Link href={hrefFor(page + 1)} className="text-muted-foreground hover:text-foreground">Next →</Link> : <span />}
    </nav>
  );
}
