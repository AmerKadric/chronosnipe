import { BrandMark } from "@/components/shell/brand-mark";
import { GlobalSearch } from "@/components/shell/global-search";
import { MobileNav } from "@/components/shell/mobile-nav";
import { SidebarNav } from "@/components/shell/sidebar-nav";
import { ThemeToggle } from "@/components/shell/theme-toggle";
import { UserMenu } from "@/components/shell/user-menu";
import { DemoBanner } from "@/components/common/demo-banner";
import { getSessionUser } from "@/lib/auth/session";
import { isDemoMode, isSupabaseConfigured } from "@/lib/env";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const user = await getSessionUser();
  const isAdmin = user?.role === "admin";
  return (
    <div className="flex min-h-dvh">
      <a href="#main" className="sr-only z-50 rounded bg-primary px-3 py-2 text-primary-foreground focus:not-sr-only focus:fixed focus:top-3 focus:left-3">Skip to content</a>
      <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-r bg-sidebar px-3 py-5 lg:flex">
        <div className="px-3 pb-7">
          <BrandMark />
        </div>
        <div className="flex-1 overflow-y-auto">
          <SidebarNav isAdmin={isAdmin} />
        </div>
        <p className="px-3 pt-4 text-[0.68rem] leading-relaxed text-muted-foreground/80">
          Prices are asking prices observed at retailers, not completed sales.
        </p>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b bg-background/85 px-4 backdrop-blur-md sm:px-8">
          <MobileNav isAdmin={isAdmin} />
          <div className="lg:hidden">
            <BrandMark />
          </div>
          <div className="hidden flex-1 md:block">
            <GlobalSearch />
          </div>
          <div className="ml-auto flex items-center gap-1.5">
            <ThemeToggle />
            <UserMenu user={user} authAvailable={isSupabaseConfigured()} />
          </div>
        </header>
        {isDemoMode() && <DemoBanner />}
        <main id="main" className="mx-auto w-full max-w-[1320px] flex-1 px-4 py-8 sm:px-8">
          {children}
        </main>
      </div>
    </div>
  );
}
