import type { Metadata } from "next";
import Link from "next/link";
import { UnsubscribeButton } from "@/components/auth/unsubscribe-button";
import { BrandMark } from "@/components/shell/brand-mark";

export const metadata: Metadata = { title: "Unsubscribe", robots: { index: false } };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Unsubscribing needs a click (not just a page visit) so link scanners in
// mail clients can't unsubscribe people by prefetching the URL.
export default async function UnsubscribePage({ searchParams }: PageProps<"/unsubscribe">) {
  const { token } = await searchParams;
  const valid = typeof token === "string" && UUID.test(token);
  return (
    <main className="flex min-h-dvh items-center justify-center px-4">
      <div className="w-full max-w-sm space-y-6">
        <BrandMark />
        <h1 className="font-serif text-3xl tracking-tight">Alert emails</h1>
        {valid ? <UnsubscribeButton token={token} /> : <p className="text-sm text-muted-foreground">This unsubscribe link is incomplete. Use the link from the email, or change notifications in Settings.</p>}
        <Link href="/settings" className="inline-block text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">Notification settings</Link>
      </div>
    </main>
  );
}
