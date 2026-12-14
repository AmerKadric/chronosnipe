import Link from "next/link";
import { LockKeyhole } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { isSupabaseConfigured } from "@/lib/env";
import { cn } from "@/lib/utils";
import { EmptyState } from "./empty-state";

/** Shown in place of a personal page when nobody is signed in. */
export function AuthGate({ next, what }: { next: string; what: string }) {
  const available = isSupabaseConfigured();
  return (
    <EmptyState
      icon={<LockKeyhole className="size-6" />}
      title={available ? `Sign in to see your ${what}` : "Accounts are not enabled here"}
      description={
        available
          ? `Your ${what} is private to your account.`
          : "This deployment is running without a database, so sign-in, watchlists, alerts and collections are switched off. Browsing, deals and market data still work."
      }
      action={available ? <Link href={`/login?next=${encodeURIComponent(next)}`} className={cn(buttonVariants())}>Sign in</Link> : undefined}
    />
  );
}
