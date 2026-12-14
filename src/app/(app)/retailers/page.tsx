import type { Metadata } from "next";
import { ExternalLink } from "lucide-react";
import { EmptyState } from "@/components/common/empty-state";
import { PageHeader, Section } from "@/components/common/page-header";
import type { ProviderInfo } from "@/lib/domain/types";
import { formatMoney, formatRelative, humanize } from "@/lib/format";
import { getMarketView } from "@/lib/market/view";
import { isSafeUrl } from "@/lib/security/url";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Retailers" };

const STATUS_TONE: Record<ProviderInfo["status"], string> = {
  healthy: "text-positive",
  degraded: "text-gold",
  failing: "text-negative",
  disabled: "text-muted-foreground",
  unconfigured: "text-muted-foreground",
};

function integration(provider: ProviderInfo | undefined, demo: boolean, isDemoRetailer: boolean) {
  if (isDemoRetailer) return { label: "Demonstration data", tone: "text-chart-3", detail: "Fictional retailer used to show how the product works." };
  if (!provider) return { label: "Manual / CSV only", tone: "text-muted-foreground", detail: "Listings are added by an administrator." };
  if (provider.kind === "planned") return { label: "Planned", tone: "text-muted-foreground", detail: provider.notes ?? "Not connected yet." };
  if (demo || provider.status === "unconfigured") return { label: "Not configured", tone: "text-muted-foreground", detail: "API credentials have not been added to this deployment." };
  return { label: humanize(provider.status), tone: STATUS_TONE[provider.status], detail: provider.lastSuccessAt ? `Last successful sync ${formatRelative(provider.lastSuccessAt)}.` : "No successful sync yet." };
}

export default async function RetailersPage() {
  const view = await getMarketView();
  const demo = view.mode === "demo";
  const providers = new Map(view.providers.map((p) => [p.key, p]));
  const brandName = new Map(view.brands.map((b) => [b.id, b.name]));
  const counts = new Map<string, number>();
  for (const l of view.listings) if (l.availability !== "out_of_stock") counts.set(l.retailerId, (counts.get(l.retailerId) ?? 0) + 1);
  const retailers = [...view.retailers].sort((a, b) => (counts.get(b.id) ?? 0) - (counts.get(a.id) ?? 0) || a.name.localeCompare(b.name));

  return (
    <div className="space-y-10">
      <PageHeader
        eyebrow="Tools"
        title="Retailers"
        description="Where listings come from, how each source is connected, and what we know about the seller. ChronoSniper only uses approved APIs, affiliate feeds and manual entry; it does not scrape retailer websites."
      />

      <Section title="Sellers and data sources" description="Reliability is an editorial 0–100 rating of seller track record (returns, authenticity guarantees, dispute handling). It feeds 10% of each deal score.">
        {retailers.length === 0 ? <EmptyState title="No retailers yet" /> : (
          <div className="overflow-x-auto border">
            <table className="w-full min-w-[900px] text-sm">
              <thead>
                <tr className="border-b text-left text-xs text-muted-foreground">
                  <th className="px-3 py-2 font-normal">Retailer</th>
                  <th className="px-3 py-2 font-normal">Seller type</th>
                  <th className="px-3 py-2 font-normal">Integration</th>
                  <th className="px-3 py-2 text-right font-normal">Reliability</th>
                  <th className="px-3 py-2 text-right font-normal">Listings</th>
                  <th className="px-3 py-2 font-normal">Shipping · tax · returns</th>
                  <th className="px-3 py-2 font-normal">Authorized for</th>
                </tr>
              </thead>
              <tbody>
                {retailers.map((r) => {
                  const isDemo = r.name.includes("(demo)");
                  const i = integration(r.providerKey ? providers.get(r.providerKey) : undefined, demo, isDemo);
                  const site = r.websiteUrl && isSafeUrl(r.websiteUrl) ? r.websiteUrl : null;
                  return (
                    <tr key={r.id} className="border-b align-top last:border-0">
                      <td className="px-3 py-3">
                        <div className="flex items-center gap-1.5">
                          {r.name}
                          {site && !isDemo && <a href={site} target="_blank" rel="noopener noreferrer" aria-label={`${r.name} website (opens in a new tab)`} className="text-muted-foreground hover:text-foreground"><ExternalLink className="size-3" /></a>}
                        </div>
                        {r.affiliateProgram && <p className="mt-0.5 text-[0.7rem] text-muted-foreground">Affiliate: {r.affiliateProgram}</p>}
                      </td>
                      <td className="px-3 py-3">{humanize(r.sellerType)}</td>
                      <td className="max-w-64 px-3 py-3"><span className={cn("text-xs font-medium", i.tone)}>{i.label}</span><p className="mt-0.5 text-[0.7rem] leading-relaxed text-muted-foreground">{i.detail}</p></td>
                      <td className="tnum px-3 py-3 text-right">{Math.round(r.reliabilityScore * 100)}</td>
                      <td className="tnum px-3 py-3 text-right">{counts.get(r.id) ?? 0}</td>
                      <td className="px-3 py-3 text-xs text-muted-foreground">
                        {r.defaultShipping === null ? "Shipping varies" : r.defaultShipping === 0 ? "Free shipping" : `${formatMoney(r.defaultShipping)} shipping`}
                        {" · "}{r.collectsSalesTax === null ? "tax unknown" : r.collectsSalesTax ? "collects sales tax" : "no sales tax collected"}
                        {" · "}{r.returnPolicyDays ? `${r.returnPolicyDays}-day returns` : "returns unknown"}
                      </td>
                      <td className="px-3 py-3 text-xs text-muted-foreground">{r.authorizedBrandIds.length ? r.authorizedBrandIds.map((id) => brandName.get(id)).filter(Boolean).join(", ") : "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      <Section title="Affiliate disclosure">
        <div className="max-w-3xl space-y-2 text-sm leading-relaxed text-muted-foreground">
          <p>Some retailer links are affiliate links. If you buy through one, ChronoSniper may earn a commission at no extra cost to you. Affiliate links are marked with <code className="text-xs">rel=&quot;sponsored&quot;</code>.</p>
          <p>Affiliate relationships never change deal scores, the order of listings, or which listings are shown. Scores are computed from the published formula on the Live Deals page.</p>
        </div>
      </Section>
    </div>
  );
}
