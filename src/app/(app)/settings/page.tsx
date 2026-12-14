import type { Metadata } from "next";
import { updatePreferences, updateProfile } from "@/app/actions/settings";
import { AuthGate } from "@/components/common/auth-gate";
import { PageHeader, Section } from "@/components/common/page-header";
import { CheckRow, Field, NativeSelect, TextInput } from "@/components/forms/fields";
import { ActionForm } from "@/components/watch/action-form";
import { getSessionUser } from "@/lib/auth/session";
import { formatDate } from "@/lib/format";
import { getMarketView } from "@/lib/market/view";
import { getPreferences } from "@/lib/user/data";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  const user = await getSessionUser();
  const header = <PageHeader eyebrow="Account" title="Settings" />;
  if (!user) return <div className="space-y-8">{header}<AuthGate next="/settings" what="settings" /></div>;
  const [prefs, view] = await Promise.all([getPreferences(user.id), getMarketView()]);
  const p = prefs ?? { emailEnabled: true, digestFrequency: "instant" as const, defaultCooldownHours: 24, preferredRetailerIds: [], unsubscribedAt: null };
  const retailers = view.retailers.filter((r) => r.isActive && !r.name.includes("(demo)")).sort((a, b) => a.name.localeCompare(b.name));

  return (
    <div className="max-w-3xl space-y-12">
      {header}

      <Section title="Profile" description={user.email ? `Signed in as ${user.email}.` : undefined}>
        <ActionForm action={updateProfile} submitLabel="Save profile">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Display name" htmlFor="s-name"><TextInput id="s-name" name="displayName" maxLength={80} defaultValue={user.displayName ?? ""} /></Field>
            <Field label="Sales-tax rate (%)" htmlFor="s-tax" hint="Used to estimate tax on the retailer comparison table, only where the retailer collects it. Leave empty if you’d rather not estimate.">
              <TextInput id="s-tax" name="estimatedTaxRate" inputMode="decimal" defaultValue={user.estimatedTaxRate ?? ""} placeholder="e.g. 8.875" />
            </Field>
          </div>
        </ActionForm>
      </Section>

      <Section title="Notifications" description="How price alerts reach you by email. Triggered alerts always appear on the Alerts page.">
        {p.unsubscribedAt && (
          <p className="mb-4 border-l-2 border-gold bg-surface px-4 py-3 text-sm">You unsubscribed from alert emails on {formatDate(p.unsubscribedAt)}. Turn email on below to resume.</p>
        )}
        <ActionForm action={updatePreferences} submitLabel="Save notifications">
          <CheckRow id="s-email" name="emailEnabled" value="on" label="Email me when alerts trigger" defaultChecked={p.emailEnabled && !p.unsubscribedAt} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Delivery" htmlFor="s-digest">
              <NativeSelect id="s-digest" name="digestFrequency" defaultValue={p.digestFrequency}>
                <option value="instant">As they happen</option>
                <option value="daily">Daily digest</option>
                <option value="weekly">Weekly digest</option>
                <option value="off">Don’t email</option>
              </NativeSelect>
            </Field>
            <Field label="Default cooldown (hours)" htmlFor="s-cool" hint="Minimum time between two notifications from the same alert.">
              <TextInput id="s-cool" name="defaultCooldownHours" type="number" min={1} max={720} defaultValue={p.defaultCooldownHours} required />
            </Field>
          </div>
          <fieldset>
            <legend className="mb-1.5 text-xs font-medium text-foreground/80">Preferred retailers</legend>
            <p className="mb-2 text-[0.7rem] text-muted-foreground">Used by “strong deal from a preferred retailer” alerts.</p>
            {retailers.length === 0 ? <p className="text-xs text-muted-foreground">No retailers are connected yet.</p> : (
              <div className="grid gap-x-6 sm:grid-cols-2">
                {retailers.map((r) => (
                  <CheckRow key={r.id} id={`pr-${r.id}`} name="preferredRetailerIds[]" value={r.id} label={r.name} defaultChecked={p.preferredRetailerIds.includes(r.id)} />
                ))}
              </div>
            )}
          </fieldset>
        </ActionForm>
      </Section>

      <Section title="Plan">
        <p className="text-sm text-muted-foreground">Everyone is on the free plan: up to 200 watchlist items and 50 active alerts. Paid plans are not available.</p>
      </Section>
    </div>
  );
}
