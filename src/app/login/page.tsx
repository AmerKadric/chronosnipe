import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { LoginForm } from "@/components/auth/login-form";
import { BrandMark } from "@/components/shell/brand-mark";
import { getSessionUser } from "@/lib/auth/session";
import { safeNextPath } from "@/lib/auth/redirect";
import { isSupabaseConfigured } from "@/lib/env";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const sp = await searchParams;
  const next = safeNextPath(sp.next);
  if (await getSessionUser()) redirect(next);
  const available = isSupabaseConfigured();
  const failed = sp.error === "link";
  return (
    <main className="flex min-h-dvh items-center justify-center px-4">
      <div className="w-full max-w-sm space-y-8">
        <BrandMark />
        <div>
          <h1 className="font-serif text-3xl tracking-tight">Sign in</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {available ? "We’ll email you a one-time link. No password needed. New here? The same link creates your account." : "Accounts are not enabled on this deployment because no database is configured. You can still browse watches, deals and market data."}
          </p>
        </div>
        {failed && <p role="alert" className="border-l-2 border-negative px-4 py-2 text-sm">That sign-in link was invalid or has expired. Request a new one.</p>}
        {available && <LoginForm next={next} />}
        <Link href="/" className="inline-block text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">← Back to ChronoSniper</Link>
      </div>
    </main>
  );
}
