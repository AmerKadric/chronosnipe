"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { readCompare, writeCompare } from "@/lib/compare-store";

/**
 * Keeps the compare tray (localStorage) and the URL in step. Visiting /compare
 * without a `w` parameter restores the tray; with one (a shared link, or after
 * removing a watch) the URL becomes the tray.
 */
export function CompareSync({ slugs, fromUrl }: { slugs: string[]; fromUrl: boolean }) {
  const router = useRouter();
  useEffect(() => {
    if (!fromUrl) {
      const saved = readCompare();
      if (saved.length) router.replace(`/compare?w=${saved.map(encodeURIComponent).join(",")}`);
    } else {
      writeCompare(slugs);
    }
  }, [slugs, fromUrl, router]);
  return null;
}
