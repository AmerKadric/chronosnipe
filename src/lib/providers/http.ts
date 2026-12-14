// HTTP client for provider adapters: timeouts, host allow-listing, bounded
// retries with exponential backoff, and Retry-After support. Adapters never
// call fetch directly.

import { assertSafeUrl } from "@/lib/security/url";

export class ProviderError extends Error {
  constructor(
    message: string,
    readonly kind: "config" | "auth" | "rate_limited" | "timeout" | "http" | "parse" | "network",
    readonly status?: number,
    readonly retryable = false,
  ) {
    super(message);
    this.name = "ProviderError";
  }
}

export interface RetryPolicy {
  maxAttempts: number;
  baseDelayMs: number;
  maxDelayMs: number;
}

export const DEFAULT_RETRY: RetryPolicy = { maxAttempts: 3, baseDelayMs: 500, maxDelayMs: 8000 };

export interface ProviderFetchOptions extends RequestInit {
  allowedHosts: string[];
  timeoutMs?: number;
  retry?: RetryPolicy;
  /** Injected in tests. */
  fetchImpl?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
}

const defaultSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export function backoffDelay(attempt: number, policy: RetryPolicy, retryAfterHeader?: string | null): number {
  if (retryAfterHeader) {
    const secs = Number(retryAfterHeader);
    if (Number.isFinite(secs) && secs >= 0) return Math.min(secs * 1000, policy.maxDelayMs);
  }
  // Exponential backoff with full jitter would be non-deterministic; use bounded
  // exponential plus a small deterministic spread per attempt.
  return Math.min(policy.baseDelayMs * 2 ** (attempt - 1) + attempt * 37, policy.maxDelayMs);
}

export async function providerFetch(rawUrl: string, opts: ProviderFetchOptions): Promise<Response> {
  const { allowedHosts, timeoutMs = 10_000, retry = DEFAULT_RETRY, fetchImpl = fetch, sleep = defaultSleep, ...init } = opts;
  const url = assertSafeUrl(rawUrl, { allowedHosts });
  let lastError: ProviderError | null = null;

  for (let attempt = 1; attempt <= retry.maxAttempts; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetchImpl(url, { ...init, signal: controller.signal, redirect: "error" });
      if (res.ok) return res;
      const retryable = res.status === 429 || res.status >= 500;
      lastError = new ProviderError(
        `HTTP ${res.status} from ${url.hostname}`,
        res.status === 401 || res.status === 403 ? "auth" : res.status === 429 ? "rate_limited" : "http",
        res.status,
        retryable,
      );
      if (!retryable || attempt === retry.maxAttempts) throw lastError;
      await sleep(backoffDelay(attempt, retry, res.headers.get("retry-after")));
    } catch (err) {
      if (err instanceof ProviderError) {
        if (!err.retryable || attempt === retry.maxAttempts) throw err;
        continue;
      }
      const aborted = err instanceof Error && err.name === "AbortError";
      lastError = new ProviderError(aborted ? `Timed out after ${timeoutMs}ms` : `Network error: ${(err as Error).message}`, aborted ? "timeout" : "network", undefined, true);
      if (attempt === retry.maxAttempts) throw lastError;
      await sleep(backoffDelay(attempt, retry));
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastError ?? new ProviderError("Request failed", "network");
}

export async function readJson<T>(res: Response): Promise<T> {
  try {
    return (await res.json()) as T;
  } catch {
    throw new ProviderError("Malformed JSON response", "parse");
  }
}
