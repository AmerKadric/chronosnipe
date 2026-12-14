/** Only same-site relative paths are allowed as post-login destinations (prevents open redirects). */
export function safeNextPath(raw: unknown): string {
  if (typeof raw !== "string") return "/";
  if (!raw.startsWith("/") || raw.startsWith("//") || raw.startsWith("/\\") || raw.length > 300) return "/";
  return raw;
}
