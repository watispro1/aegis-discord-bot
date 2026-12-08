/**
 * "Return to this page after logging in": the dashboard path a signed-out
 * visitor was trying to open, carried through Discord's login in a short-lived
 * cookie. Only same-site dashboard paths are ever accepted, so the value can
 * never send someone to another site (no open redirect).
 */

/** Cookie holding the path to return to after login (plain name on http, __Host- on https). */
export const RETURN_COOKIE = "aegis_next";
export const HOST_RETURN_COOKIE = "__Host-aegis_next";
/** Longest path kept; anything longer is dropped rather than cut. */
export const RETURN_PATH_MAX = 300;

/**
 * The path if it is a dashboard page Thalor may send someone back to after
 * login, else null. Accepts "/dashboard/<…>" with an optional query string;
 * refuses other sites ("//host", "\\host", schemes), dot segments, control
 * characters, and the auth endpoints themselves (which would loop).
 */
export function safeReturnPath(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const value = raw.trim();
  if (!value || value.length > RETURN_PATH_MAX) return null;
  if (!value.startsWith("/dashboard/")) return null;
  // Control characters, backslashes and whitespace never appear in a path Thalor builds.
  for (const ch of value) {
    const code = ch.charCodeAt(0);
    if (code < 0x20 || code === 0x7f || ch === "\\" || /\s/.test(ch)) return null;
  }
  if (value.includes("//")) return null;
  const [path, ...rest] = value.split("#");
  if (rest.length) return null;
  const [pathname] = path.split("?");
  if (!/^\/dashboard(\/[A-Za-z0-9_.~%-]+)+\/?$/.test(pathname)) return null;
  if (pathname.split("/").some(seg => seg === "." || seg === ".." || /%2e|%2f|%5c/i.test(seg))) return null;
  if (/^\/dashboard\/(login|callback|logout|logout-all|refresh)(\/|$)/.test(pathname)) return null;
  return path;
}

/** The path a Referer header points at, when it is one of this dashboard's own pages. */
export function returnPathFromReferer(referer: unknown, origin: string | null | undefined): string | null {
  if (typeof referer !== "string" || !referer) return null;
  let url: URL;
  try { url = new URL(referer); } catch { return null; }
  if (origin) {
    try { if (new URL(origin).origin !== url.origin) return null; } catch { return null; }
  }
  return safeReturnPath(url.pathname + url.search);
}

/** "/dashboard/login" with the page to come back to, when there is one. */
export function loginHref(next: string | null | undefined): string {
  const safe = safeReturnPath(next);
  return safe ? `/dashboard/login?next=${encodeURIComponent(safe)}` : "/dashboard/login";
}
