import "server-only";
import { Resend } from "resend";
import { serverEnv, siteUrl } from "@/lib/env";

export interface AlertEmailItem {
  message: string;
  watchUrl: string;
  createdAt: string;
}

export function emailConfigured(): boolean {
  const env = serverEnv();
  return Boolean(env.RESEND_API_KEY && env.ALERT_FROM_EMAIL);
}

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function renderAlertEmail(items: AlertEmailItem[], unsubscribeUrl: string): { subject: string; html: string; text: string } {
  const subject = items.length === 1 ? `ChronoSniper alert: ${items[0].message.slice(0, 80)}` : `ChronoSniper: ${items.length} price alerts`;
  const rows = items
    .map((i) => `<tr><td style="padding:14px 0;border-bottom:1px solid #e7e1d6;font:15px/1.5 Georgia,serif;color:#1c1b19">${escape(i.message)}<br><a href="${escape(i.watchUrl)}" style="color:#8a6d2f;font:13px/1.4 -apple-system,Segoe UI,sans-serif">View watch and all listings →</a></td></tr>`)
    .join("");
  const html = `<!doctype html><html><body style="margin:0;background:#f6f3ee;padding:32px 16px">
<table role="presentation" width="100%" style="max-width:560px;margin:0 auto;background:#fffdf9;border:1px solid #e7e1d6;padding:28px">
<tr><td style="font:600 12px/1 -apple-system,Segoe UI,sans-serif;letter-spacing:.18em;text-transform:uppercase;color:#8a6d2f;padding-bottom:18px">ChronoSniper</td></tr>
${rows}
<tr><td style="padding-top:20px;font:12px/1.6 -apple-system,Segoe UI,sans-serif;color:#7a756c">Prices are retailer asking prices observed by ChronoSniper and may have changed since this email was sent. Always confirm the final price, seller and warranty on the retailer's site.<br><br>
<a href="${escape(siteUrl())}/settings" style="color:#7a756c">Notification settings</a> · <a href="${escape(unsubscribeUrl)}" style="color:#7a756c">Unsubscribe from alert emails</a></td></tr>
</table></body></html>`;
  const text = `${items.map((i) => `${i.message}\n${i.watchUrl}`).join("\n\n")}\n\nAsking prices may have changed. Unsubscribe: ${unsubscribeUrl}`;
  return { subject, html, text };
}

export async function sendAlertEmail(to: string, items: AlertEmailItem[], unsubscribeToken: string): Promise<{ ok: boolean; error?: string }> {
  const env = serverEnv();
  if (!env.RESEND_API_KEY || !env.ALERT_FROM_EMAIL) return { ok: false, error: "Email not configured" };
  const unsubscribeUrl = `${siteUrl()}/unsubscribe?token=${encodeURIComponent(unsubscribeToken)}`;
  const oneClick = `${siteUrl()}/api/unsubscribe?token=${encodeURIComponent(unsubscribeToken)}`;
  const { subject, html, text } = renderAlertEmail(items, unsubscribeUrl);
  const resend = new Resend(env.RESEND_API_KEY);
  const { error } = await resend.emails.send({
    from: env.ALERT_FROM_EMAIL,
    to,
    subject,
    html,
    text,
    headers: { "List-Unsubscribe": `<${oneClick}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
  });
  return error ? { ok: false, error: error.message } : { ok: true };
}
