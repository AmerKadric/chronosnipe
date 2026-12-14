import type { Metadata } from "next";
import Link from "next/link";
import { BellOff, BellRing, Trash } from "lucide-react";
import { deleteAlert, markAllEventsRead, setAlertActive } from "@/app/actions/alerts";
import { ActionButton } from "@/components/common/action-button";
import { AuthGate } from "@/components/common/auth-gate";
import { EmptyState } from "@/components/common/empty-state";
import { PageHeader, Section } from "@/components/common/page-header";
import { WatchLink } from "@/components/common/watch-link";
import { buttonVariants } from "@/components/ui/button";
import { ALERT_KIND_LABEL } from "@/lib/alerts/labels";
import { getSessionUser } from "@/lib/auth/session";
import { formatDateTime, formatMoney, formatRelative, humanize } from "@/lib/format";
import { getMarketView } from "@/lib/market/view";
import { getAlerts, getPreferences } from "@/lib/user/data";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Price alerts" };

const EMAIL_STATUS: Record<string, string> = { pending: "Email queued", sending: "Sending", sent: "Emailed", skipped: "Not emailed", failed: "Email failed" };

export default async function AlertsPage() {
  const user = await getSessionUser();
  const header = <PageHeader eyebrow="Personal" title="Price alerts" description="Alerts are checked after every price sync. Each alert has a cooldown, and the same event is never sent twice." />;
  if (!user) return <div className="space-y-8">{header}<AuthGate next="/alerts" what="alerts" /></div>;

  const [{ alerts, events }, prefs, view] = await Promise.all([getAlerts(user.id), getPreferences(user.id), getMarketView()]);
  const unread = events.filter((e) => !e.readAt).length;
  const alertWatch = new Map(alerts.map((a) => [a.id, view.watchById.get(a.watchId)]));
  const emailOff = prefs && (!prefs.emailEnabled || prefs.unsubscribedAt || prefs.digestFrequency === "off");

  return (
    <div className="space-y-10">
      {header}
      {emailOff && (
        <p className="border-l-2 border-gold bg-surface px-4 py-3 text-sm">
          Email notifications are off, so triggered alerts only appear on this page. <Link href="/settings" className="underline underline-offset-4">Change in settings</Link>.
        </p>
      )}

      <Section title={`Your alerts (${alerts.length})`} description="Create alerts from any watch page.">
        {alerts.length === 0 ? (
          <EmptyState title="No alerts yet" description="Open a watch and choose “Price alert” to be told when it hits your price, drops, comes back in stock and more." action={<Link href="/watches" className={cn(buttonVariants())}>Explore watches</Link>} />
        ) : (
          <ul className="divide-y border-y">
            {alerts.map((a) => {
              const watch = view.watchById.get(a.watchId);
              const s = watch ? view.summaries.get(watch.id) : undefined;
              const condition =
                a.kind === "below_target" ? `below ${formatMoney(a.targetPrice)}`
                : a.kind === "percent_drop" ? `${a.percentDrop}% below ${formatMoney(a.baselinePrice)}`
                : ALERT_KIND_LABEL[a.kind].toLowerCase();
              const filters = [...a.conditions.map(humanize), ...a.sellerTypes.map(humanize)];
              return (
                <li key={a.id} className={cn("grid gap-3 py-4 md:grid-cols-[minmax(0,2fr)_minmax(0,2fr)_auto] md:items-center", !a.isActive && "opacity-60")}>
                  {watch ? <WatchLink watch={watch} /> : <span className="text-sm text-muted-foreground">Watch no longer tracked</span>}
                  <div className="text-sm">
                    <div>{a.kind === "below_target" || a.kind === "percent_drop" ? `Price ${condition}` : ALERT_KIND_LABEL[a.kind]}</div>
                    <div className="mt-0.5 text-xs text-muted-foreground">
                      Lowest ask now {formatMoney(s?.lowestPrice ?? null)} · cooldown {a.cooldownHours}h
                      {filters.length > 0 && ` · ${filters.join(", ")}`}
                      {a.lastTriggeredAt && ` · last triggered ${formatRelative(a.lastTriggeredAt)}`}
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <ActionButton action={setAlertActive.bind(null, a.id, !a.isActive)} variant="outline">
                      {a.isActive ? <><BellOff className="size-3.5" /> Pause</> : <><BellRing className="size-3.5" /> Resume</>}
                    </ActionButton>
                    <ActionButton action={deleteAlert.bind(null, a.id)} confirm="Delete this alert? Its history will be removed too." size="icon-sm" aria-label="Delete alert"><Trash className="size-3.5" /></ActionButton>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Section>

      <Section
        title="Recent notifications"
        description="The last 50 triggered alerts."
        action={unread > 0 ? <ActionButton action={markAllEventsRead} variant="outline">Mark {unread} as read</ActionButton> : undefined}
      >
        {events.length === 0 ? (
          <EmptyState title="Nothing has triggered yet" description="When an alert fires, it is listed here as well as emailed." />
        ) : (
          <ul className="divide-y border-y">
            {events.map((e) => {
              const watch = alertWatch.get(e.alertId);
              return (
                <li key={e.id} className="flex items-start gap-3 py-3">
                  <span aria-hidden className={cn("mt-1.5 size-1.5 shrink-0 rounded-full", e.readAt ? "bg-transparent" : "bg-gold")} />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm">{e.message}{!e.readAt && <span className="sr-only"> (unread)</span>}</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {watch && <Link href={`/watches/${watch.slug}`} className="hover:text-foreground">{watch.brandName} {watch.model}</Link>}
                      {watch && " · "}
                      <time dateTime={e.createdAt} title={formatDateTime(e.createdAt)}>{formatRelative(e.createdAt)}</time> · {EMAIL_STATUS[e.emailStatus] ?? e.emailStatus}
                    </p>
                  </div>
                  {e.price !== null && <span className="tnum text-sm">{formatMoney(e.price)}</span>}
                </li>
              );
            })}
          </ul>
        )}
      </Section>
    </div>
  );
}
