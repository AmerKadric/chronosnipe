import { Bell, Bookmark, ChartLine, Columns3, Compass, LayoutDashboard, Settings, ShieldCheck, Store, Tag, Watch } from "lucide-react";

export const NAV_ITEMS = [
  { href: "/", label: "Overview", icon: LayoutDashboard },
  { href: "/watches", label: "Explore Watches", icon: Compass },
  { href: "/deals", label: "Live Deals", icon: Tag },
  { href: "/market", label: "Market Intelligence", icon: ChartLine },
  { href: "/watchlist", label: "Watchlist", icon: Bookmark, group: "personal" },
  { href: "/alerts", label: "Price Alerts", icon: Bell, group: "personal" },
  { href: "/collection", label: "My Collection", icon: Watch, group: "personal" },
  { href: "/compare", label: "Compare Watches", icon: Columns3, group: "tools" },
  { href: "/retailers", label: "Retailers", icon: Store, group: "tools" },
  { href: "/settings", label: "Settings", icon: Settings, group: "tools" },
] as const;

export const ADMIN_ITEM = { href: "/admin", label: "Admin", icon: ShieldCheck } as const;

export function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}
