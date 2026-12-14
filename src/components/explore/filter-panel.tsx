"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useTransition } from "react";
import { CheckRow, Field, TextInput } from "@/components/forms/fields";
import { Button } from "@/components/ui/button";
import { CONDITIONS, WARRANTY_TYPES, SELLER_TYPES } from "@/lib/domain/types";
import { humanize } from "@/lib/format";

const STORAGE_KEY = "chronosniper:explore-filters";
type MultiKey = "brand" | "dial" | "movement" | "case" | "bracelet" | "condition" | "retailer" | "warranty" | "seller" | "avail";

export interface FacetData {
  brands: Array<{ slug: string; name: string; count: number }>;
  dials: string[];
  cases: string[];
  bracelets: string[];
  movements: string[];
  retailers: Array<{ slug: string; name: string }>;
}

export function FilterPanel({ facets }: { facets: FacetData }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, startTransition] = useTransition();

  // Persist filters; restore them when Explore is opened without any.
  useEffect(() => {
    const qs = params.toString();
    if (qs) {
      localStorage.setItem(STORAGE_KEY, qs);
    } else {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) router.replace(`${pathname}?${saved}`, { scroll: false });
    }
  }, [params, pathname, router]);

  const update = (mutate: (p: URLSearchParams) => void) => {
    const p = new URLSearchParams(params.toString());
    mutate(p);
    p.delete("page");
    startTransition(() => router.replace(`${pathname}${p.size ? `?${p}` : ""}`, { scroll: false }));
  };

  const values = (key: MultiKey) => (params.get(key)?.split(",").filter(Boolean) ?? []);
  const toggle = (key: MultiKey, value: string) =>
    update((p) => {
      const set = new Set(values(key));
      if (set.has(value)) set.delete(value);
      else set.add(value);
      if (set.size) p.set(key, [...set].join(","));
      else p.delete(key);
    });
  const setValue = (key: string, value: string) => update((p) => (value ? p.set(key, value) : p.delete(key)));

  const group = (title: string, key: MultiKey, options: Array<{ value: string; label: string; count?: number; disabled?: boolean }>) => (
    <fieldset className="border-t py-4">
      <legend className="eyebrow mb-2">{title}</legend>
      <div className="flex max-h-56 flex-col overflow-y-auto pr-1">
        {options.map((o) => (
          <CheckRow key={o.value} id={`f-${key}-${o.value}`} label={o.label} count={o.count} checked={values(key).includes(o.value)} disabled={o.disabled} onChange={() => toggle(key, o.value)} />
        ))}
      </div>
    </fieldset>
  );

  const numberPair = (title: string, a: string, b: string, unit: string) => (
    <fieldset className="border-t py-4">
      <legend className="eyebrow mb-2">{title}</legend>
      <div className="grid grid-cols-2 gap-2">
        <Field label={`Min ${unit}`} htmlFor={`f-${a}`}>
          <TextInput id={`f-${a}`} inputMode="decimal" defaultValue={params.get(a) ?? ""} key={`${a}-${params.get(a)}`} onBlur={(e) => setValue(a, e.target.value.replace(/[^0-9.]/g, ""))} onKeyDown={(e) => e.key === "Enter" && setValue(a, e.currentTarget.value.replace(/[^0-9.]/g, ""))} />
        </Field>
        <Field label={`Max ${unit}`} htmlFor={`f-${b}`}>
          <TextInput id={`f-${b}`} inputMode="decimal" defaultValue={params.get(b) ?? ""} key={`${b}-${params.get(b)}`} onBlur={(e) => setValue(b, e.target.value.replace(/[^0-9.]/g, ""))} onKeyDown={(e) => e.key === "Enter" && setValue(b, e.currentTarget.value.replace(/[^0-9.]/g, ""))} />
        </Field>
      </div>
    </fieldset>
  );

  const single = (title: string, key: string, unit: string, hint?: string) => (
    <fieldset className="border-t py-4">
      <legend className="eyebrow mb-2">{title}</legend>
      <Field label={`Minimum ${unit}`} htmlFor={`f-${key}`} hint={hint}>
        <TextInput id={`f-${key}`} inputMode="numeric" defaultValue={params.get(key) ?? ""} key={`${key}-${params.get(key)}`} onBlur={(e) => setValue(key, e.target.value.replace(/[^0-9.]/g, ""))} onKeyDown={(e) => e.key === "Enter" && setValue(key, e.currentTarget.value.replace(/[^0-9.]/g, ""))} />
      </Field>
    </fieldset>
  );

  return (
    <div aria-busy={pending} className={pending ? "opacity-70 transition-opacity" : "transition-opacity"}>
      <div className="flex items-center justify-between pb-3">
        <span className="text-sm font-medium">Filters</span>
        <Button
          variant="ghost"
          size="xs"
          onClick={() => {
            localStorage.removeItem(STORAGE_KEY);
            startTransition(() => router.replace(pathname, { scroll: false }));
          }}
        >
          Reset all
        </Button>
      </div>

      <fieldset className="grid gap-3 border-t py-4">
        <legend className="eyebrow mb-2">Model &amp; reference</legend>
        <Field label="Model contains" htmlFor="f-model">
          <TextInput id="f-model" defaultValue={params.get("model") ?? ""} key={`model-${params.get("model")}`} onBlur={(e) => setValue("model", e.target.value.trim())} onKeyDown={(e) => e.key === "Enter" && setValue("model", e.currentTarget.value.trim())} placeholder="e.g. PRX" />
        </Field>
        <Field label="Reference number" htmlFor="f-ref">
          <TextInput id="f-ref" className="font-mono" defaultValue={params.get("ref") ?? ""} key={`ref-${params.get("ref")}`} onBlur={(e) => setValue("ref", e.target.value.trim())} onKeyDown={(e) => e.key === "Enter" && setValue("ref", e.currentTarget.value.trim())} placeholder="e.g. T137.407" />
        </Field>
      </fieldset>

      {group("Brand", "brand", facets.brands.map((b) => ({ value: b.slug, label: b.name, count: b.count, disabled: b.count === 0 && !values("brand").includes(b.slug) })))}
      {numberPair("Price (lowest ask)", "min", "max", "$")}
      {numberPair("Case diameter", "dmin", "dmax", "mm")}
      {group("Dial colour", "dial", facets.dials.map((d) => ({ value: d, label: d })))}
      {group("Movement", "movement", facets.movements.map((m) => ({ value: m, label: humanize(m) })))}
      {group("Case material", "case", facets.cases.map((c) => ({ value: c, label: c })))}
      {group("Bracelet / strap", "bracelet", facets.bracelets.map((c) => ({ value: c, label: c })))}
      {single("Water resistance", "wr", "metres")}
      {group("Condition", "condition", CONDITIONS.map((c) => ({ value: c, label: humanize(c) })))}
      {group("Seller type", "seller", SELLER_TYPES.map((c) => ({ value: c, label: humanize(c) })))}
      <fieldset className="border-t py-4">
        <legend className="eyebrow mb-2">Authorized dealer</legend>
        <CheckRow id="f-ad" label="Authorized dealers & boutiques only" checked={params.get("ad") === "1"} onChange={(e) => setValue("ad", e.target.checked ? "1" : "")} />
      </fieldset>
      {group("Retailer", "retailer", facets.retailers.map((r) => ({ value: r.slug, label: r.name })))}
      {group("Warranty", "warranty", WARRANTY_TYPES.map((w) => ({ value: w, label: humanize(w) })))}
      {single("Discount vs. market median", "disc", "% below median", "Compares the lowest ask with the median of current asks, not MSRP.")}
      {group("Availability", "avail", [
        { value: "in_stock", label: "In stock" },
        { value: "limited", label: "Limited" },
        { value: "preorder", label: "Pre-order" },
        { value: "out_of_stock", label: "Out of stock" },
      ])}
    </div>
  );
}
