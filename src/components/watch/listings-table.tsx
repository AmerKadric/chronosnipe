import { ExternalLink } from "lucide-react";
import { DealPill } from "@/components/common/deal-pill";
import { FreshnessLabel } from "@/components/common/data-status";
import type { ScoredListing } from "@/lib/market/analytics";
import { estimateTotalCost, SEGMENT_LABEL } from "@/lib/pricing/stats";
import { formatMoney, formatRelative, humanize } from "@/lib/format";
import { isSafeUrl } from "@/lib/security/url";

const SELLER_STATUS: Record<string, string> = {
  authorized_dealer: "Authorized dealer",
  brand_boutique: "Brand boutique",
  grey_market: "Grey market",
  pre_owned_dealer: "Pre-owned dealer",
  private_seller: "Private seller",
  marketplace: "Marketplace seller",
};

export function ListingsTable({ rows, taxRate, now, demo }: { rows: ScoredListing[]; taxRate: number | null; now: Date; demo: boolean }) {
  const sorted = [...rows].sort((a, b) => estimateTotalCost(a.listing, taxRate).total - estimateTotalCost(b.listing, taxRate).total);
  return (
    <div className="overflow-x-auto border-y">
      <table className="w-full min-w-[960px] text-sm">
        <caption className="sr-only">Current listings, cheapest estimated total first</caption>
        <thead>
          <tr className="border-b text-left text-xs text-muted-foreground">
            <th scope="col" className="py-2.5 pr-3 font-normal">Seller</th>
            <th scope="col" className="px-3 font-normal text-right">Price</th>
            <th scope="col" className="px-3 font-normal text-right">Shipping</th>
            <th scope="col" className="px-3 font-normal text-right">Est. tax</th>
            <th scope="col" className="px-3 font-normal text-right">Est. total</th>
            <th scope="col" className="px-3 font-normal">Condition</th>
            <th scope="col" className="px-3 font-normal">Warranty</th>
            <th scope="col" className="px-3 font-normal">Availability</th>
            <th scope="col" className="px-3 font-normal">Deal score</th>
            <th scope="col" className="px-3 font-normal">Checked</th>
            <th scope="col" className="pl-3 font-normal"><span className="sr-only">Link</span></th>
          </tr>
        </thead>
        <tbody>
          {sorted.map(({ listing: l, deal }) => {
            const cost = estimateTotalCost(l, taxRate);
            const href = l.affiliateUrl ?? l.url;
            const linkOk = !demo && isSafeUrl(href);
            return (
              <tr key={l.id} className="border-b align-top last:border-0">
                <td className="py-3 pr-3">
                  <div>{l.retailer.name}</div>
                  <div className="text-xs text-muted-foreground">{SELLER_STATUS[l.retailer.sellerType]}</div>
                </td>
                <td className="tnum px-3 py-3 text-right">{formatMoney(l.price, l.currency)}</td>
                <td className="tnum px-3 py-3 text-right text-muted-foreground">{cost.shipping === null ? "Unknown" : cost.shipping === 0 ? "Free" : formatMoney(cost.shipping, l.currency, { cents: true })}</td>
                <td className="tnum px-3 py-3 text-right text-muted-foreground" title={cost.tax === null ? "Set your tax rate in Settings, or the retailer's tax policy is unknown" : undefined}>{cost.tax === null ? "—" : formatMoney(cost.tax, l.currency)}</td>
                <td className="tnum px-3 py-3 text-right">
                  {formatMoney(cost.total, l.currency)}
                  {cost.isPartial && <div className="text-[0.65rem] text-muted-foreground">excl. unknowns</div>}
                </td>
                <td className="px-3 py-3 text-muted-foreground">{humanize(l.condition)}</td>
                <td className="px-3 py-3 text-muted-foreground">{humanize(l.warranty)}{l.warrantyMonths ? ` · ${l.warrantyMonths} mo` : ""}</td>
                <td className="px-3 py-3 text-muted-foreground">
                  {humanize(l.availability)}
                  {l.auctionEndsAt && <div className="text-xs text-gold">Auction ends {formatRelative(l.auctionEndsAt, now)}</div>}
                </td>
                <td className="px-3 py-3">
                  <details className="group">
                    <summary className="cursor-pointer list-none [&::-webkit-details-marker]:hidden">
                      <DealPill score={deal.score} classification={deal.classification} confidence={deal.confidence} />
                      <span className="ml-1.5 text-[0.65rem] text-muted-foreground underline-offset-2 group-open:underline">why?</span>
                    </summary>
                    <div className="mt-2 w-80 space-y-1.5 border bg-popover p-3 text-xs shadow-lg">
                      <p className="text-foreground">{deal.summary}</p>
                      <p className="text-muted-foreground">Compared within: {SEGMENT_LABEL[deal.segment]}. MSRP is not used.</p>
                      <ul className="space-y-1 border-t pt-1.5">
                        {deal.components.map((c) => (
                          <li key={c.key} className="flex gap-2">
                            <span className="tnum w-12 shrink-0 text-right text-muted-foreground">{c.available ? `${c.points.toFixed(1)}/${c.max}` : "n/a"}</span>
                            <span><span className="text-foreground/90">{c.label}.</span> <span className="text-muted-foreground">{c.detail}</span></span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </details>
                </td>
                <td className="px-3 py-3"><FreshnessLabel freshness={l.freshness} checkedAt={l.lastCheckedAt} /></td>
                <td className="py-3 pl-3 text-right">
                  {linkOk ? (
                    <a href={href} target="_blank" rel={l.affiliateUrl ? "sponsored noopener noreferrer" : "noopener noreferrer"} className="inline-flex items-center gap-1 text-xs text-gold hover:underline">
                      View <ExternalLink className="size-3" aria-hidden />
                      <span className="sr-only">(opens {l.retailer.name} in a new tab)</span>
                    </a>
                  ) : (
                    <span className="text-xs text-muted-foreground" title="Demonstration listing: there is no real product page">No link</span>
                  )}
                  {l.affiliateUrl && <div className="text-[0.6rem] text-muted-foreground">Affiliate link</div>}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
