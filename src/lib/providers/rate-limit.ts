// Token-bucket rate limiter.
//
// Scope: one process. On Vercel each cron invocation is a single function
// run, so per-run limiting is what matters for provider quotas (requests are
// made sequentially inside a run). The same class backs the per-IP limiter for
// public API routes, which is best-effort on serverless; see README.

export class TokenBucket {
  private tokens: number;
  private last: number;

  constructor(
    private readonly capacity: number,
    private readonly refillPerMs: number,
    private readonly clock: () => number = Date.now,
  ) {
    this.tokens = capacity;
    this.last = clock();
  }

  static perMinute(n: number, clock?: () => number) {
    return new TokenBucket(n, n / 60_000, clock);
  }

  private refill() {
    const now = this.clock();
    this.tokens = Math.min(this.capacity, this.tokens + (now - this.last) * this.refillPerMs);
    this.last = now;
  }

  tryTake(): boolean {
    this.refill();
    if (this.tokens >= 1) {
      this.tokens -= 1;
      return true;
    }
    return false;
  }

  /** Milliseconds until a token is available (0 if one is available now). */
  waitTime(): number {
    this.refill();
    return this.tokens >= 1 ? 0 : Math.ceil((1 - this.tokens) / this.refillPerMs);
  }

  async take(sleep: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms))): Promise<void> {
    for (;;) {
      if (this.tryTake()) return;
      await sleep(this.waitTime());
    }
  }
}

const buckets = new Map<string, TokenBucket>();

/** Keyed limiter for inbound requests (e.g. per IP + route). */
export function checkRateLimit(key: string, perMinute: number): boolean {
  let b = buckets.get(key);
  if (!b) {
    b = TokenBucket.perMinute(perMinute);
    buckets.set(key, b);
    if (buckets.size > 10_000) buckets.clear(); // bound memory
  }
  return b.tryTake();
}
