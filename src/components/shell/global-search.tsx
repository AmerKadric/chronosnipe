"use client";

import { Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

/** Header search: submits to Explore with ?q=. "/" focuses it. */
export function GlobalSearch() {
  const router = useRouter();
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (e.key === "/" && !["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName) && !target.isContentEditable) {
        e.preventDefault();
        ref.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return (
    <form
      role="search"
      className="relative w-full max-w-md"
      onSubmit={(e) => {
        e.preventDefault();
        const q = new FormData(e.currentTarget).get("q")?.toString().trim();
        router.push(q ? `/watches?q=${encodeURIComponent(q)}` : "/watches");
      }}
    >
      <label htmlFor="global-search" className="sr-only">Search watches by brand, model or reference</label>
      <Search className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden />
      <input
        ref={ref}
        id="global-search"
        name="q"
        placeholder="Search brand, model or reference"
        autoComplete="off"
        className="h-8 w-full rounded-[var(--radius)] border border-input bg-transparent pr-10 pl-8 text-sm placeholder:text-muted-foreground/70 focus-visible:border-ring focus-visible:outline-none"
      />
      <kbd className="pointer-events-none absolute top-1/2 right-2.5 hidden -translate-y-1/2 rounded-sm border px-1.5 font-mono text-[0.65rem] text-muted-foreground sm:block">/</kbd>
    </form>
  );
}
