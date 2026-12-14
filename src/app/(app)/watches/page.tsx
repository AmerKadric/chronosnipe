import type { Metadata } from "next";
import { Suspense } from "react";
import { EmptyState } from "@/components/common/empty-state";
import { PageHeader } from "@/components/common/page-header";
import { FilterPanel } from "@/components/explore/filter-panel";
import { MobileFilters } from "@/components/explore/mobile-filters";
import { Pagination, ResultsGrid, ResultsTable } from "@/components/explore/results";
import { ExploreToolbar } from "@/components/explore/toolbar";
import type { ScoredListing } from "@/lib/market/analytics";
import { exploreWatches, facets as getFacets, filtersToQuery, paginate, parseFilters } from "@/lib/market/explore";
import { getMarketView } from "@/lib/market/view";

export const metadata: Metadata = { title: "Explore watches" };

export default async function ExplorePage({ searchParams }: PageProps<"/watches">) {
  const [view, sp] = await Promise.all([getMarketView(), searchParams]);
  const filters = parseFilters(sp);
  const rows = exploreWatches(view.watches, view.idx.listingsByWatch, view.summaries, filters);
  const { items, page, pages, total } = paginate(rows, filters.page);
  const f = getFacets(view.watches, view.listings);
  const facetData = {
    ...f,
    brands: view.brands.map((b) => ({ slug: b.slug, name: b.name, count: view.watches.filter((w) => w.brandId === b.id).length })),
  };
  const bestDeal = new Map<string, ScoredListing>();
  for (const s of view.scored) {
    const cur = bestDeal.get(s.watch.id);
    if (s.deal.score !== null && (!cur || (cur.deal.score ?? -1) < s.deal.score)) bestDeal.set(s.watch.id, s);
  }
  const activeCount = Object.entries(filters).filter(([k, v]) => !["sort", "view", "page", "q"].includes(k) && (Array.isArray(v) ? v.length : v !== undefined)).length;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Catalog"
        title={filters.q ? `Results for “${filters.q}”` : "Explore watches"}
        description="Every reference is tracked separately: dial variants, sizes and movements never share a price history."
        actions={<Suspense><MobileFilters facets={facetData} active={activeCount} /></Suspense>}
      />
      <div className="grid gap-8 lg:grid-cols-[230px_1fr]">
        <aside className="hidden lg:block" aria-label="Filters">
          <Suspense>
            <FilterPanel facets={facetData} />
          </Suspense>
        </aside>
        <div className="min-w-0 space-y-4">
          <Suspense>
            <ExploreToolbar total={total} view={filters.view} sort={filters.sort} />
          </Suspense>
          {items.length === 0 ? (
            <EmptyState title="No watches match these filters" description="Try widening the price range or removing a filter. Listing-level filters (condition, retailer, warranty) only match watches with a qualifying active listing." />
          ) : filters.view === "table" ? (
            <ResultsTable rows={items} bestDeal={bestDeal} />
          ) : (
            <ResultsGrid rows={items} bestDeal={bestDeal} demo={view.mode === "demo"} />
          )}
          <Pagination page={page} pages={pages} hrefFor={(p) => `/watches?${filtersToQuery({ ...filters, page: p })}`} />
        </div>
      </div>
    </div>
  );
}
