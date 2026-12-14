"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { ADMIN_ITEM, NAV_ITEMS, isActive } from "./nav-items";

const GROUP_LABEL: Record<string, string> = { personal: "Personal", tools: "Tools" };

export function SidebarNav({ isAdmin, onNavigate }: { isAdmin: boolean; onNavigate?: () => void }) {
  const pathname = usePathname();
  const items = isAdmin ? [...NAV_ITEMS, { ...ADMIN_ITEM, group: "admin" as const }] : NAV_ITEMS;
  return (
    <nav aria-label="Primary" className="flex flex-col gap-0.5">
      {items.map((item, i) => {
        const groupOf = (it: (typeof items)[number] | undefined) => (it && "group" in it ? it.group : undefined);
        const group = groupOf(item);
        const header = group && group !== groupOf(items[i - 1]) ? (GROUP_LABEL[group] ?? "Administration") : null;
        const active = isActive(pathname, item.href);
        const Icon = item.icon;
        return (
          <div key={item.href}>
            {header && <div className="eyebrow mt-5 mb-1.5 px-3">{header}</div>}
            <Link
              href={item.href}
              onClick={onNavigate}
              aria-current={active ? "page" : undefined}
              className={cn(
                "group relative flex items-center gap-3 rounded-[var(--radius)] px-3 py-2 text-[0.84rem] text-sidebar-foreground/75 transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:outline-2 focus-visible:outline-ring",
                active && "bg-sidebar-accent text-sidebar-accent-foreground",
              )}
            >
              {active && <span aria-hidden className="absolute inset-y-1.5 left-0 w-px bg-gold" />}
              <Icon className={cn("size-4 shrink-0 opacity-60 group-hover:opacity-90", active && "text-gold opacity-100")} strokeWidth={1.6} />
              {item.label}
            </Link>
          </div>
        );
      })}
    </nav>
  );
}
