import Link from "next/link";
import { LogIn } from "lucide-react";
import type { SessionUser } from "@/lib/auth/session";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function UserMenu({ user, authAvailable }: { user: SessionUser | null; authAvailable: boolean }) {
  if (!user) {
    if (!authAvailable) return null;
    return (
      <Link href="/login" className={cn(buttonVariants({ variant: "outline", size: "sm" }), "gap-1.5")}>
        <LogIn className="size-3.5" /> Sign in
      </Link>
    );
  }
  const name = user.displayName || user.email || "Account";
  return (
    <div className="flex items-center gap-2">
      <Link href="/settings" className="hidden max-w-40 truncate text-sm text-muted-foreground hover:text-foreground sm:block" title={user.email ?? undefined}>
        {name}
      </Link>
      <form action="/auth/signout" method="post">
        <button type="submit" className={cn(buttonVariants({ variant: "ghost", size: "sm" }))}>Sign out</button>
      </form>
    </div>
  );
}
