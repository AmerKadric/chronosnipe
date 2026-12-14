"use client";

import { useRouter } from "next/navigation";
import { NativeSelect } from "@/components/forms/fields";

export function ComparePicker({ options, current }: { options: Array<{ slug: string; label: string }>; current: string[] }) {
  const router = useRouter();
  return (
    <NativeSelect
        aria-label="Add a watch to compare"
        value=""
        className="w-72"
        onChange={(e) => {
          if (!e.target.value) return;
          router.push(`/compare?w=${[...current, e.target.value].map(encodeURIComponent).join(",")}`);
        }}
      >
        <option value="">Add a watch…</option>
        {options.filter((o) => !current.includes(o.slug)).map((o) => <option key={o.slug} value={o.slug}>{o.label}</option>)}
      </NativeSelect>
  );
}
