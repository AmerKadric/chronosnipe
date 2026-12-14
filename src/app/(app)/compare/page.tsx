import type { Metadata } from "next";
import Link from "next/link";
import { X } from "lucide-react";
import { ComparePicker } from "@/components/compare/compare-picker";
import { CompareSync } from "@/components/compare/compare-sync";
import { DealPill } from "@/components/common/deal-pill";
import { EmptyState } from "@/components/common/empty-state";
import { PageHeader } from "@/components/common/page-header";
import { PriceDelta } from "@/components/common/price-delta";
import { WatchThumb } from "@/components/common/watch-link";
import { specRows } from "@/components/watch/specs-table";
import { COMPARE_MAX } from "@/lib/compare-store";
import { formatMoney } from "@/lib/format";
import { getMarketView } from "@/lib/market/view";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Compare watches" };

export default async function ComparePage({ searchParams }: PageProps<"/compare">) {
  const [view, sp] = await Promise.all([getMarketView(), searchParams]);
  const raw = typeof sp.w === "string" ? sp.w.split(",") : [];
  const slugs = [...new Set(raw.map((s) => s.trim()).filter((s) => /^[a-z0-9-]{1,120}$/.test(s)))].slice(0, COMPARE_MAX);
  const watches = slugs.map((s) => view.watchBySlug.get(s)).filter((w) => w !== undefined);
  const validSlugs = watches.map((w) => w.slug);
  const options = view.watches.map((w) => ({ slug: w.slug, label: `${w.brandName} ${w.model} · ${w.reference}` })).sort((a, b) => a.label.localeCompare(b.label));
  const without = (slug: string) => {
    const rest = validSlugs.filter((s) => s !== slug);
    return rest.length ? `/compare?w=${rest.join(",")}` : "/compare?w=";
  };

  const market = watches.map((w) => {
    const s = view.summaries.get(w.id)!;
    const best = view.scored.filter((x) => x.watch.id === w.id && x.deal.score !== null).sort((a, b) => b.deal.score! - a.deal.score!)[0];
    return { s, best };
  });
  const marketRows: Array<{ label: string; cells: React.ReactNode[]; values: Array<string | number | null> }> = [
    { label: "Lowest current ask", values: market.map((m) => m.s.lowestPrice), cells: market.map((m) => formatMoney(m.s.lowestPrice)) },
    { label: "Median current ask", values: market.map((m) => m.s.medianPrice), cells: market.map((m) => formatMoney(m.s.medianPrice)) },
    { label: "Lowest observed ask", values: market.map((m) => m.s.observedLow), cells: market.map((m) => formatMoney(m.s.observedLow)) },
    { label: "30-day change", values: market.map((m) => m.s.change30dPct), cells: market.map((m) => <PriceDelta key="d" pct={m.s.change30dPct} />) },
    { label: "Active listings", values: market.map((m) => m.s.activeListings), cells: market.map((m) => String(m.s.activeListings)) },
    { label: "Best-scored listing", values: market.map((m) => m.best?.deal.score ?? null), cells: market.map((m) => (m.best ? <DealPill key="p" score={m.best.deal.score} classification={m.best.deal.classification} confidence={m.best.deal.confidence} /> : <span key="n" className="text-xs text-muted-foreground">Not scored</span>)) },
    { label: "Official MSRP", values: watches.map((w) => w.officialMsrp), cells: watches.map((w) => (w.officialMsrp && w.msrpVerifiedAt ? formatMoney(w.officialMsrp) : <span key="m" className="text-xs text-muted-foreground">Not verified</span>)) },
  ];
  const specs = watches.map(specRows);
  const specLabels = specs[0]?.map(([k]) => k) ?? [];
  const differs = (vals: Array<string | number | null>) => new Set(vals.map((v) => (v === null ? "∅" : String(v)))).size > 1;
  const grid = { gridTemplateColumns: `minmax(9rem,1fr) repeat(${Math.max(1, watches.length)}, minmax(11rem,1.4fr))` };

  return (
    <div className="space-y-8">
      <CompareSync slugs={validSlugs} fromUrl={typeof sp.w === "string"} />
      <PageHeader
        eyebrow="Tools"
        title="Compare watches"
        description={`Up to ${COMPARE_MAX} references side by side. Rows where the watches differ are highlighted. There is no overall winner: which differences matter is your call.`}
        actions={watches.length < COMPARE_MAX ? <ComparePicker options={options} current={validSlugs} /> : undefined}
      />

      {watches.length === 0 ? (
        <EmptyState title="Nothing to compare yet" description="Add watches with the picker above, or use “Compare” on any watch page." action={<Link href="/watches" className="text-sm underline underline-offset-4">Explore watches</Link>} />
      ) : (
        <div className="overflow-x-auto">
          <div className="min-w-max">
            <div className="grid border-b pb-4" style={grid}>
              <div />
              {watches.map((w) => (
                <div key={w.id} className="relative px-3">
                  <Link href={without(w.slug)} aria-label={`Remove ${w.model} from comparison`} className="absolute top-0 right-2 rounded-sm p-1 text-muted-foreground hover:text-foreground"><X className="size-3.5" /></Link>
                  <WatchThumb watch={w} size={72} />
                  <Link href={`/watches/${w.slug}`} className="mt-3 block pr-6 text-sm hover:text-gold"><span className="text-muted-foreground">{w.brandName}</span> {w.model}</Link>
                  <p className="font-mono text-[0.7rem] text-muted-foreground">{w.reference}</p>
                </div>
              ))}
            </div>

            <h2 className="eyebrow mt-6 mb-1">Market (asking prices)</h2>
            {marketRows.map((r) => (
              <div key={r.label} className={cn("grid border-b py-2.5 text-sm", watches.length > 1 && differs(r.values) && "bg-gold/[0.06]")} style={grid}>
                <div className="px-2 text-muted-foreground">{r.label}</div>
                {r.cells.map((c, i) => <div key={i} className="tnum px-3">{c}</div>)}
              </div>
            ))}

            <h2 className="eyebrow mt-8 mb-1">Specifications</h2>
            {specLabels.map((label, row) => {
              const vals = specs.map((s) => s[row][1]);
              return (
                <div key={label} className={cn("grid border-b py-2.5 text-sm", watches.length > 1 && differs(vals) && "bg-gold/[0.06]")} style={grid}>
                  <div className="px-2 text-muted-foreground">{label}</div>
                  {vals.map((v, i) => <div key={i} className={cn("px-3", v === null && "text-muted-foreground/60 italic")}>{v ?? "Not yet verified"}</div>)}
                </div>
              );
            })}
          </div>
          <p className="mt-4 text-xs text-muted-foreground"><span className="mr-1.5 inline-block size-2.5 bg-gold/20 align-middle" /> Highlighted rows differ between the selected watches (an unverified value counts as different).</p>
        </div>
      )}
    </div>
  );
}
