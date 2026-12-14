import type { Metadata } from "next";
import { LockKeyhole, Trash } from "lucide-react";
import { deleteCollectionItem } from "@/app/actions/collection";
import { ActionButton } from "@/components/common/action-button";
import { AuthGate } from "@/components/common/auth-gate";
import { DemoTag } from "@/components/common/data-status";
import { EmptyState } from "@/components/common/empty-state";
import { PageHeader } from "@/components/common/page-header";
import { Stat, StatRow } from "@/components/common/stat";
import { WatchLink } from "@/components/common/watch-link";
import { CollectionItemDialog, PhotoDialog, ServiceDialog } from "@/components/user/collection-dialogs";
import { getSessionUser } from "@/lib/auth/session";
import { formatDate, formatMoney, humanize } from "@/lib/format";
import { getMarketView, type MarketView } from "@/lib/market/view";
import { median, segmentOf } from "@/lib/pricing/stats";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getCollection } from "@/lib/user/data";

export const metadata: Metadata = { title: "My collection" };

/** Median current pre-owned ask, or null. Never presented as a resale value. */
function estimateValue(view: MarketView, watchId: string): { value: number; basis: string } | null {
  const listings = (view.idx.listingsByWatch.get(watchId) ?? []).filter((l) => l.availability !== "out_of_stock");
  const preOwned = listings.filter((l) => segmentOf(l.condition, l.retailer.sellerType) === "pre_owned").map((l) => l.price);
  if (preOwned.length >= 2) return { value: median(preOwned)!, basis: `median of ${preOwned.length} pre-owned asks` };
  return null;
}

export default async function CollectionPage() {
  const user = await getSessionUser();
  const header = (
    <PageHeader
      eyebrow="Personal · Private"
      title="My collection"
      description="Watches you own, with purchase details, service history and photos. Only you can see this page."
    />
  );
  if (!user) return <div className="space-y-8">{header}<AuthGate next="/collection" what="collection" /></div>;

  const [items, view, db] = await Promise.all([getCollection(user.id), getMarketView(), createSupabaseServerClient()]);
  const paths = items.flatMap((i) => i.photoPaths);
  const signed = new Map<string, string>();
  if (db && paths.length) {
    const { data } = await db.storage.from("collection-photos").createSignedUrls(paths, 3600);
    for (const s of data ?? []) if (s.signedUrl && s.path) signed.set(s.path, s.signedUrl);
  }
  const catalog = view.watches.map((w) => ({ id: w.id, label: `${w.brandName} ${w.model} · ${w.reference}` })).sort((a, b) => a.label.localeCompare(b.label));
  const rows = items.map((i) => {
    const watch = i.watchId ? view.watchById.get(i.watchId) ?? null : null;
    return { item: i, watch, estimate: watch ? estimateValue(view, watch.id) : null };
  });
  const spent = rows.reduce((s, r) => s + (r.item.purchasePrice ?? 0), 0);
  const estimated = rows.filter((r) => r.estimate);
  const estTotal = estimated.reduce((s, r) => s + r.estimate!.value, 0);
  const demo = view.mode === "demo";

  return (
    <div className="space-y-8">
      {header}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="flex items-center gap-2 text-xs text-muted-foreground"><LockKeyhole className="size-3.5" /> Private by default. Photos are stored in a private bucket and shown through links that expire after an hour.</p>
        <CollectionItemDialog catalog={catalog} />
      </div>

      <StatRow>
        <Stat label="Watches" value={rows.length} />
        <Stat label="Total spent" value={formatMoney(spent)} hint="from purchase prices you entered" />
        <Stat label="Estimated market value" value={estimated.length ? <>{formatMoney(estTotal)}<DemoTag show={demo} /></> : "—"} hint={estimated.length ? `${estimated.length} of ${rows.length} watches have enough pre-owned asks` : "needs current pre-owned listings"} />
        <Stat label="Services logged" value={rows.reduce((s, r) => s + r.item.serviceHistory.length, 0)} />
      </StatRow>

      {rows.length === 0 ? (
        <EmptyState title="Your collection is empty" description="Add the watches you own to keep purchase details, service history and photos in one place." />
      ) : (
        <ul className="space-y-px border bg-border">
          {rows.map(({ item, watch, estimate }) => {
            const label = watch ? `${watch.brandName} ${watch.model}` : `${item.customBrand ?? ""} ${item.customModel ?? ""}`.trim();
            const gain = estimate && item.purchasePrice ? estimate.value - item.purchasePrice : null;
            return (
              <li key={item.id} className="grid gap-5 bg-background p-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
                <div className="space-y-3">
                  {watch ? <WatchLink watch={watch} /> : (
                    <div><p className="text-sm">{label}</p>{item.customReference && <p className="font-mono text-[0.7rem] text-muted-foreground">{item.customReference}</p>}<p className="text-[0.7rem] text-muted-foreground">Not in the catalog · no market data</p></div>
                  )}
                  {item.photoPaths.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {item.photoPaths.map((p) => signed.get(p) ? (
                        // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URLs from private storage
                        <a key={p} href={signed.get(p)} target="_blank" rel="noopener noreferrer"><img src={signed.get(p)} alt={`Photo of ${label}`} className="size-16 rounded-sm border object-cover" /></a>
                      ) : null)}
                    </div>
                  )}
                  <div className="flex flex-wrap gap-1">
                    <CollectionItemDialog catalog={catalog} item={item} label={label} />
                    <ServiceDialog itemId={item.id} label={label} />
                    <PhotoDialog itemId={item.id} label={label} />
                    <ActionButton action={deleteCollectionItem.bind(null, item.id)} confirm={`Remove ${label} from your collection? Its photos and service history will be deleted.`} size="icon-sm" aria-label={`Remove ${label}`}><Trash className="size-3.5" /></ActionButton>
                  </div>
                </div>
                <div className="space-y-4">
                  <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-xs sm:grid-cols-4">
                    <div><dt className="text-muted-foreground">Paid</dt><dd className="tnum mt-0.5 text-sm">{formatMoney(item.purchasePrice)}</dd></div>
                    <div><dt className="text-muted-foreground">Bought</dt><dd className="mt-0.5 text-sm">{item.purchaseDate ? formatDate(item.purchaseDate) : "—"}</dd>{item.purchaseLocation && <dd className="text-muted-foreground">{item.purchaseLocation}</dd>}</div>
                    <div><dt className="text-muted-foreground">Condition</dt><dd className="mt-0.5 text-sm">{humanize(item.condition)}</dd></div>
                    <div><dt className="text-muted-foreground">Warranty until</dt><dd className="mt-0.5 text-sm">{item.warrantyExpiresOn ? formatDate(item.warrantyExpiresOn) : "—"}</dd></div>
                    <div className="col-span-2">
                      <dt className="text-muted-foreground">Estimated value</dt>
                      <dd className="tnum mt-0.5 text-sm">
                        {estimate ? <>{formatMoney(estimate.value)}{gain !== null && <span className={gain >= 0 ? "ml-2 text-xs text-positive" : "ml-2 text-xs text-negative"}>{gain >= 0 ? "+" : "−"}{formatMoney(Math.abs(gain))} vs. paid</span>}</> : "Not enough data"}
                      </dd>
                      {estimate && <dd className="text-muted-foreground">{estimate.basis}. Asking prices, not a guaranteed resale value.</dd>}
                    </div>
                  </dl>
                  {item.serviceHistory.length > 0 && (
                    <div>
                      <p className="eyebrow mb-1.5">Service history</p>
                      <ul className="space-y-1 text-xs">
                        {[...item.serviceHistory].sort((a, b) => b.date.localeCompare(a.date)).map((s, i) => (
                          <li key={i} className="flex gap-3"><span className="tnum w-24 shrink-0 text-muted-foreground">{formatDate(s.date)}</span><span className="flex-1">{s.description}</span>{s.cost != null && <span className="tnum">{formatMoney(s.cost)}</span>}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {item.notes && <p className="border-t pt-3 text-xs leading-relaxed text-muted-foreground">{item.notes}</p>}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
