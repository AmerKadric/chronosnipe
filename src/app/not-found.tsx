import Link from "next/link";
import { BrandMark } from "@/components/shell/brand-mark";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export default function NotFound() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-6 px-4 text-center">
      <BrandMark />
      <div>
        <p className="eyebrow mb-2">404</p>
        <h1 className="font-serif text-3xl">Not in the catalog</h1>
        <p className="mt-2 max-w-sm text-sm text-muted-foreground">We couldn’t find that page or watch. The reference may have been retired or the link mistyped.</p>
      </div>
      <div className="flex gap-2">
        <Link href="/watches" className={cn(buttonVariants())}>Explore watches</Link>
        <Link href="/" className={cn(buttonVariants({ variant: "outline" }))}>Overview</Link>
      </div>
    </main>
  );
}
