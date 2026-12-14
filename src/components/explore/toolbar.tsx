"use client";

import { Check, Copy, LayoutGrid, List } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { NativeSelect } from "@/components/forms/fields";
import { Button } from "@/components/ui/button";
import { SORT_LABEL, SORTS } from "@/lib/market/explore";
import { cn } from "@/lib/utils";

export function ExploreToolbar({ total, view, sort }: { total: number; view: "grid" | "table"; sort: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [copied, setCopied] = useState(false);
  const withParam = (k: string, v: string | null) => {
    const p = new URLSearchParams(params.toString());
    if (v === null) p.delete(k);
    else p.set(k, v);
    return `${pathname}${p.size ? `?${p}` : ""}`;
  };
  return (
    <div className="flex flex-wrap items-center gap-3 border-b pb-3">
      <p className="tnum text-sm text-muted-foreground" aria-live="polite">
        {total} {total === 1 ? "watch" : "watches"}
      </p>
      <div className="ml-auto flex items-center gap-2">
        <label htmlFor="sort" className="sr-only">Sort by</label>
        <NativeSelect id="sort" value={sort} className="w-auto" onChange={(e) => router.replace(withParam("sort", e.target.value === "relevance" ? null : e.target.value), { scroll: false })}>
          {SORTS.map((s) => <option key={s} value={s}>{SORT_LABEL[s]}</option>)}
        </NativeSelect>
        <div className="flex border" role="group" aria-label="Layout">
          <Link href={withParam("view", null)} scroll={false} aria-label="Grid layout" aria-current={view === "grid" ? "true" : undefined} className={cn("p-1.5 text-muted-foreground hover:text-foreground", view === "grid" && "bg-accent text-foreground")}>
            <LayoutGrid className="size-4" />
          </Link>
          <Link href={withParam("view", "table")} scroll={false} aria-label="Table layout" aria-current={view === "table" ? "true" : undefined} className={cn("border-l p-1.5 text-muted-foreground hover:text-foreground", view === "table" && "bg-accent text-foreground")}>
            <List className="size-4" />
          </Link>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={async () => {
            await navigator.clipboard.writeText(window.location.href);
            setCopied(true);
            setTimeout(() => setCopied(false), 1600);
          }}
        >
          {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
          {copied ? "Copied" : "Share search"}
        </Button>
      </div>
    </div>
  );
}
