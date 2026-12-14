import Link from "next/link";
import type { Watch } from "@/lib/domain/types";
import { WatchFace } from "./watch-face";

export function WatchThumb({ watch, size = 40 }: { watch: Watch; size?: number }) {
  return (
    <div className="shrink-0 rounded-sm border bg-surface p-1" style={{ width: size, height: size }}>
      {watch.imageUrl ? (
        // eslint-disable-next-line @next/next/no-img-element -- licensed images are remote and admin-supplied
        <img src={watch.imageUrl} alt={`${watch.brandName} ${watch.model}`} className="size-full object-contain" />
      ) : (
        <WatchFace dialColor={watch.dialColor} chrono={watch.specs?.complications.includes("Chronograph")} label={`${watch.brandName} ${watch.model}`} className="size-full" />
      )}
    </div>
  );
}

export function WatchLink({ watch, showThumb = true }: { watch: Watch; showThumb?: boolean }) {
  return (
    <Link href={`/watches/${watch.slug}`} className="group flex min-w-0 items-center gap-3 rounded-sm focus-visible:outline-2 focus-visible:outline-ring">
      {showThumb && <WatchThumb watch={watch} />}
      <span className="min-w-0">
        <span className="block truncate text-sm group-hover:text-gold">
          <span className="text-muted-foreground">{watch.brandName}</span> {watch.model}
        </span>
        <span className="block truncate font-mono text-[0.7rem] text-muted-foreground">{watch.reference}</span>
      </span>
    </Link>
  );
}
