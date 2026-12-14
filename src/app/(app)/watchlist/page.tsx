import type { Metadata } from "next";
import Link from "next/link";
import { LayoutGrid, Rows3, Trash } from "lucide-react";
import { deleteWatchlist, removeWatchlistItem } from "@/app/actions/watchlist";
import { ActionButton } from "@/components/common/action-button";
import { AuthGate } from "@/components/common/auth-gate";
import { DemoTag } from "@/components/common/data-status";
import { EmptyState } from "@/components/common/empty-state";
import { PageHeader } from "@/components/common/page-header";
import { PriceDelta } from "@/components/common/price-delta";
import { Stat, StatRow } from "@/components/common/stat";
import { WatchLink, WatchThumb } from "@/components/common/watch-link";
import { buttonVariants } from "@/components/ui/button";
import { EditItemDialog, NewListDialog } from "@/components/user/watchlist-dialogs";
import { getSessionUser } from "@/lib/auth/session";
import { formatMoney } from "@/lib/format";
import { getMarketView } from "@/lib/market/view";
import { pctChange } from "@/lib/pricing/stats";
import { getWatchlists } from "@/lib/user/data";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Watchlist" };
const PRIORITY = { 1: "High", 2: "Medium", 3: "Low" } as const;

export default async function WatchlistPage({ searchParams }: PageProps<"/watchlist">) {
  const user = await getSessionUser();
  const header = <PageHeader eyebrow="Personal" title="Watchlist" description="Watches you are following, with target prices and how far the market is from them." />;
  if (!user) return <div className="space-y-8">{header}<AuthGate next="/watchlist" what="watchlist" /></div>;

  const [{ lists, items }, view, sp] = await Promise.all([getWatchlists(user.id), getMarketView(), searchParams]);
  const listParam = typeof sp.list === "string" ? sp.list : undefined;
  const mode = sp.view === "table" ? "table" : "grid";
  const active = lists.find((l) => l.id === listParam) ?? null;
  const shown = items.filter((i) => !active || i.watchlistId === active.id);
  const rows = shown
    .map((i) => {
      const watch = view.watchById.get(i.watchId);
      if (!watch) return null;
      const s = view.summaries.get(watch.id)!;
      const now = s.lowestPrice;
      return {
        item: i,
        watch,
        s,
        toTarget: now !== null && i.targetPrice !== null ? now - i.targetPrice : null,
        sinceAdded: now !== null && i.priceWhenAdded !== null ? pctChange(i.priceWhenAdded, now) : null,
        saved: now !== null && i.priceWhenAdded !== null ? i.priceWhenAdded - now : null,
      };
    })
    .filter((r): r is NonNullable<typeof r> => r !== null);
  const atTarget = rows.filter((r) => r.toTarget !== null && r.toTarget <= 0).length;
  const totalSaved = rows.reduce((sum, r) => sum + Math.max(0, r.saved ?? 0), 0);
  const href = (q: Record<string, string | undefined>) => {
    const u = new URLSearchParams();
    const merged = { list: active?.id, view: mode === "table" ? "table" : undefined, ...q };
    for (const [k, v] of Object.entries(merged)) if (v) u.set(k, v);
    const s = u.toString();
    return s ? `/watchlist?${s}` : "/watchlist";
  };
  const listOptions = lists.map((l) => ({ id: l.id, name: l.name }));
  const demo = view.mode === "demo";

  return (
    <div className="space-y-8">
      {header}
      <StatRow>
        <Stat label="Watching" value={rows.length} hint={`${lists.length} list${lists.length === 1 ? "" : "s"}`} />
        <Stat label="At or below target" value={atTarget} accent={atTarget > 0} />
        <Stat label="Cheaper since saved" value={rows.filter((r) => (r.saved ?? 0) > 0).length} hint="lowest ask fell after you added it" />
        <Stat label="Total price drop" value={<>{formatMoney(totalSaved)}<DemoTag show={demo} /></>} hint="sum of drops since saved, lowest asks" />
      </StatRow>

      <div className="flex flex-wrap items-center gap-2 border-b pb-4">
        <nav aria-label="Lists" className="flex flex-wrap gap-1">
          <Link href={href({ list: undefined })} aria-current={!active ? "page" : undefined} className={cn(buttonVariants({ variant: !active ? "secondary" : "ghost", size: "sm" }))}>All</Link>
          {lists.map((l) => (
            <Link key={l.id} href={href({ list: l.id })} aria-current={active?.id === l.id ? "page" : undefined} className={cn(buttonVariants({ variant: active?.id === l.id ? "secondary" : "ghost", size: "sm" }))}>
              {l.name} <span className="tnum text-muted-foreground">{items.filter((i) => i.watchlistId === l.id).length}</span>
            </Link>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          {active && (
            <ActionButton action={deleteWatchlist.bind(null, active.id)} confirm={`Delete the list “${active.name}” and the watches saved in it?`} variant="ghost" className="text-negative">
              <Trash className="size-3.5" /> Delete list
            </ActionButton>
          )}
          <NewListDialog />
          <div role="group" aria-label="View" className="flex border">
            <Link href={href({ view: undefined })} aria-label="Grid view" aria-current={mode === "grid" ? "true" : undefined} className={cn("p-1.5 text-muted-foreground hover:text-foreground", mode === "grid" && "bg-accent text-foreground")}><LayoutGrid className="size-4" /></Link>
            <Link href={href({ view: "table" })} aria-label="Table view" aria-current={mode === "table" ? "true" : undefined} className={cn("border-l p-1.5 text-muted-foreground hover:text-foreground", mode === "table" && "bg-accent text-foreground")}><Rows3 className="size-4" /></Link>
          </div>
        </div>
      </div>

      {rows.length === 0 ? (
        <EmptyState title={active ? "This list is empty" : "Nothing saved yet"} description="Open any watch and choose “Save to watchlist” to track it here." action={<Link href="/watches" className={cn(buttonVariants())}>Explore watches</Link>} />
      ) : mode === "grid" ? (
        <ul className="grid gap-px border bg-border sm:grid-cols-2 xl:grid-cols-3">
          {rows.map(({ item, watch, s, toTarget, sinceAdded }) => (
            <li key={item.id} className="flex flex-col gap-4 bg-background p-5">
              <div className="flex items-start gap-3">
                <WatchThumb watch={watch} size={56} />
                <div className="min-w-0 flex-1">
                  <Link href={`/watches/${watch.slug}`} className="block truncate text-sm hover:text-gold"><span className="text-muted-foreground">{watch.brandName}</span> {watch.model}</Link>
                  <p className="font-mono text-[0.7rem] text-muted-foreground">{watch.reference}</p>
                  <p className="mt-1 text-[0.7rem] text-muted-foreground">{PRIORITY[item.priority]} priority</p>
                </div>
                <div className="flex">
                  <EditItemDialog item={item} lists={listOptions} watchName={`${watch.brandName} ${watch.model}`} />
                  <ActionButton action={removeWatchlistItem.bind(null, item.id)} size="icon-sm" aria-label={`Remove ${watch.model}`}><Trash className="size-3.5" /></ActionButton>
                </div>
              </div>
              <dl className="grid grid-cols-3 gap-3 text-xs">
                <div><dt className="text-muted-foreground">Lowest ask</dt><dd className="tnum mt-0.5 text-sm">{formatMoney(s.lowestPrice)}</dd></div>
                <div><dt className="text-muted-foreground">Target</dt><dd className="tnum mt-0.5 text-sm">{formatMoney(item.targetPrice)}</dd></div>
                <div>
                  <dt className="text-muted-foreground">To target</dt>
                  <dd className={cn("tnum mt-0.5 text-sm", toTarget !== null && toTarget <= 0 && "text-positive")}>{toTarget === null ? "—" : toTarget <= 0 ? "Reached" : formatMoney(toTarget)}</dd>
                </div>
              </dl>
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Since saved <PriceDelta pct={sinceAdded} className="ml-1" /></span>
                <span>{s.activeListings} listings</span>
              </div>
              {item.notes && <p className="border-t pt-3 text-xs leading-relaxed text-muted-foreground">{item.notes}</p>}
            </li>
          ))}
        </ul>
      ) : (
        <div className="overflow-x-auto border">
          <table className="w-full min-w-[760px] text-sm">
            <thead><tr className="border-b text-left text-xs text-muted-foreground">
              <th className="px-3 py-2 font-normal">Watch</th><th className="px-3 py-2 font-normal">Priority</th><th className="px-3 py-2 text-right font-normal">Lowest ask</th>
              <th className="px-3 py-2 text-right font-normal">Target</th><th className="px-3 py-2 text-right font-normal">To target</th><th className="px-3 py-2 text-right font-normal">Since saved</th><th className="px-3 py-2"><span className="sr-only">Actions</span></th>
            </tr></thead>
            <tbody>
              {rows.map(({ item, watch, s, toTarget, sinceAdded }) => (
                <tr key={item.id} className="border-b last:border-0">
                  <td className="px-3 py-2.5"><WatchLink watch={watch} /></td>
                  <td className="px-3 py-2.5 text-xs">{PRIORITY[item.priority]}</td>
                  <td className="tnum px-3 py-2.5 text-right">{formatMoney(s.lowestPrice)}</td>
                  <td className="tnum px-3 py-2.5 text-right">{formatMoney(item.targetPrice)}</td>
                  <td className={cn("tnum px-3 py-2.5 text-right", toTarget !== null && toTarget <= 0 && "text-positive")}>{toTarget === null ? "—" : toTarget <= 0 ? "Reached" : formatMoney(toTarget)}</td>
                  <td className="px-3 py-2.5 text-right"><PriceDelta pct={sinceAdded} /></td>
                  <td className="px-3 py-2.5 text-right whitespace-nowrap">
                    <EditItemDialog item={item} lists={listOptions} watchName={`${watch.brandName} ${watch.model}`} />
                    <ActionButton action={removeWatchlistItem.bind(null, item.id)} size="icon-sm" aria-label={`Remove ${watch.model}`}><Trash className="size-3.5" /></ActionButton>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-xs text-muted-foreground">“Since saved” compares today’s lowest ask with the lowest ask when you saved the watch. These are asking prices, not what anyone paid.</p>
    </div>
  );
}
