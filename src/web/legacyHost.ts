import type { NextFunction, Request, RequestHandler, Response } from "express";
import { siteBaseUrl } from "../config/links";

/** The Fly.io address the site used before it moved to FadeHost. */
export const FLY_LEGACY_HOST = "aegisdeno.fly.dev";

/**
 * Off by default. Set LEGACY_HOSTS=aegisdeno.fly.dev on any app that still
 * answers on the old Fly address to send those visitors to SITE_URL.
 */
export const DEFAULT_LEGACY_HOSTS: string[] = [];

/** Hostnames from LEGACY_HOSTS (comma separated), lower-cased, without ports. Unset or empty turns the redirect off. */
export function legacyHosts(raw: string | undefined = process.env.LEGACY_HOSTS): string[] {
  if (raw === undefined) return [...DEFAULT_LEGACY_HOSTS];
  return raw
    .split(",")
    .map(h => h.trim().toLowerCase().replace(/:\d+$/, ""))
    .filter(h => /^[a-z0-9.-]+$/.test(h));
}

/**
 * Sends requests that arrive on an old hostname to the same path on SITE_URL
 * with a 301. Requests already on the current host pass straight through, so
 * this is a no-op unless the old domain is still pointed at this app.
 */
export function legacyHostRedirect(hosts: string[] = legacyHosts(), base: () => string = siteBaseUrl): RequestHandler {
  const set = new Set(hosts);
  return (req: Request, res: Response, next: NextFunction) => {
    // Health checks answer on any host so the platform never sees a redirect as a failure.
    if (set.size === 0 || req.path === "/health" || req.path === "/healthz") return next();
    const host = String(req.headers.host ?? "").toLowerCase().replace(/:\d+$/, "");
    if (!set.has(host)) return next();
    const target = base();
    // Never bounce a request back to the host it came from, and never redirect to a target we cannot parse.
    let targetHost: string;
    try {
      targetHost = new URL(target).hostname.toLowerCase();
    } catch {
      return next();
    }
    if (targetHost === host) return next();
    // originalUrl is path + query; force a single leading slash so "//evil.example" cannot become a protocol-relative redirect.
    const pathAndQuery = "/" + req.originalUrl.replace(/^\/+/, "");
    res.redirect(301, target + pathAndQuery);
  };
}
