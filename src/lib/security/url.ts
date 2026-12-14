// Outbound and user-supplied URL validation.

const PRIVATE_HOST = /^(localhost|127\.|10\.|192\.168\.|169\.254\.|0\.|::1$|\[::1\]$|fc|fd|172\.(1[6-9]|2\d|3[01])\.)/i;

export interface UrlCheckOptions {
  /** If given, the hostname (or a parent domain) must be in this list. */
  allowedHosts?: string[];
}

/**
 * Returns a parsed URL if it is https, has no credentials, does not point at a
 * private/loopback address, and (optionally) is on an allowed host.
 * Throws otherwise. Used for provider requests and for listing links that are
 * rendered to users, so a hostile feed cannot inject `javascript:` or internal URLs.
 */
export function assertSafeUrl(raw: string, opts: UrlCheckOptions = {}): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error("Invalid URL");
  }
  if (url.protocol !== "https:") throw new Error("Only https URLs are allowed");
  if (url.username || url.password) throw new Error("URLs with credentials are not allowed");
  const host = url.hostname.toLowerCase();
  if (PRIVATE_HOST.test(host) || host.endsWith(".local") || host.endsWith(".internal") || !host.includes(".")) {
    throw new Error("Private or local hosts are not allowed");
  }
  if (opts.allowedHosts && !opts.allowedHosts.some((h) => host === h || host.endsWith(`.${h}`))) {
    throw new Error(`Host ${host} is not on the allow list`);
  }
  return url;
}

export function isSafeUrl(raw: string, opts: UrlCheckOptions = {}): boolean {
  try {
    assertSafeUrl(raw, opts);
    return true;
  } catch {
    return false;
  }
}
