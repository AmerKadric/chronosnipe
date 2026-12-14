import { Info } from "lucide-react";

export function DemoBanner() {
  return (
    <div role="note" className="flex items-start gap-2.5 border-b bg-chart-3/10 px-4 py-2 text-xs leading-relaxed text-foreground/85 sm:px-8">
      <Info className="mt-0.5 size-3.5 shrink-0 text-chart-3" aria-hidden />
      <p>
        <strong className="font-medium">Demonstration mode.</strong> Retailers marked “(demo)”, their listings, prices and price history are synthetic and exist only to preview ChronoSniper.
        Watch references and specifications come from the catalog (see each watch’s verification status). Connect Supabase and a data provider to track real prices.
      </p>
    </div>
  );
}
