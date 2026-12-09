/**
 * Which address a request comes from, for rate limiting.
 *
 * No client-supplied header is trusted by default. Express works out `req.ip`
 * from the `trust proxy` setting (TRUST_PROXY, default 1 hop: the address the
 * nearest proxy put last in X-Forwarded-For). A single header such as
 * Cloudflare's `CF-Connecting-IP` is read only when TRUSTED_PROXY_HEADER names
 * it, because anyone who can reach the app without going through that proxy
 * can send the header with any value.
 */
import { isIP } from "node:net";

type Env = Record<string, string | undefined>;

/** Express's `trust proxy` value when TRUST_PROXY is unset: trust exactly one proxy hop. */
export const DEFAULT_TRUST_PROXY = 1;

const HEADER_NAME = /^[a-z0-9][a-z0-9-]{0,63}$/;
/** A comma-separated list of IPs, CIDR ranges, or Express's names (loopback, linklocal, uniquelocal). */
const PROXY_LIST_ITEM = /^(loopback|linklocal|uniquelocal|[0-9a-f:.]+(\/\d{1,3})?)$/i;

/** Parse TRUST_PROXY into Express's `trust proxy` value, or null when it is malformed. */
export function parseTrustProxy(raw: string | undefined): boolean | number | string | null {
  const value = (raw ?? "").trim().toLowerCase();
  if (!value) return DEFAULT_TRUST_PROXY;
  if (value === "false" || value === "off") return false;
  if (value === "true") return true;
  if (/^\d+$/.test(value)) return Number(value);
  const items = value.split(",").map(s => s.trim()).filter(Boolean);
  if (items.length > 0 && items.every(item => PROXY_LIST_ITEM.test(item))) return items.join(",");
  return null;
}

/** Problem with TRUST_PROXY for the startup check, or null when it is valid. */
export function trustProxyProblem(raw: string): string | null {
  return parseTrustProxy(raw) === null
    ? "must be a hop count, true, false, or a comma-separated list of proxy IPs/CIDR ranges"
    : null;
}

/** Problem with TRUSTED_PROXY_HEADER for the startup check, or null when it is valid. */
export function trustedProxyHeaderProblem(raw: string): string | null {
  return HEADER_NAME.test(raw.trim().toLowerCase()) ? null : "must be a single HTTP header name, e.g. cf-connecting-ip";
}

/** The `trust proxy` setting the web server uses (malformed values fall back to the default; the startup check reports them). */
export function trustProxySetting(env: Env = process.env): boolean | number | string {
  return parseTrustProxy(env.TRUST_PROXY) ?? DEFAULT_TRUST_PROXY;
}

/** The lower-case header named by TRUSTED_PROXY_HEADER, or "" when none is trusted. */
export function trustedProxyHeader(env: Env = process.env): string {
  const name = (env.TRUSTED_PROXY_HEADER ?? "").trim().toLowerCase();
  return HEADER_NAME.test(name) ? name : "";
}

export interface ClientIpRequest {
  headers: Record<string, string | string[] | undefined>;
  ip?: string;
  socket?: { remoteAddress?: string };
}

/**
 * The client address for rate limiting: the trusted header when one is
 * configured and holds a valid IP, else Express's `req.ip`, else the socket.
 */
export function clientIp(req: ClientIpRequest, header: string = trustedProxyHeader()): string {
  if (header) {
    const raw = req.headers[header];
    // A header can arrive as a list; take the first value, the one the proxy set.
    const first = (Array.isArray(raw) ? raw[0] : raw)?.split(",")[0]?.trim();
    if (first && first.length <= 64 && isIP(first)) return first;
  }
  return req.ip || req.socket?.remoteAddress || "unknown";
}

/**
 * The rate-limit bucket for an address. IPv4 is kept as it is. An IPv6 client
 * usually holds a whole /64 and can rotate through it freely, so IPv6 is keyed
 * by its /64 prefix ("2001:db8:1:2::/64"). An IPv4-mapped address
 * (::ffff:1.2.3.4) counts as the IPv4 address. Anything else is returned unchanged.
 */
export function rateLimitKey(ip: string): string {
  const addr = ip.split("%")[0];
  if (isIP(addr) !== 6) return ip;
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(addr);
  if (mapped) return mapped[1];
  const [head, tail = ""] = addr.toLowerCase().split("::");
  const left = head ? head.split(":") : [];
  const right = addr.includes("::") && tail ? tail.split(":") : [];
  // An embedded IPv4 tail (a.b.c.d) takes two groups; it only ever sits past the /64.
  const width = (parts: string[]) => parts.reduce((n, p) => n + (p.includes(".") ? 2 : 1), 0);
  const groups = addr.includes("::") ? [...left, ...Array(Math.max(0, 8 - width(left) - width(right))).fill("0"), ...right] : left;
  return `${groups.slice(0, 4).map(g => (g.includes(".") ? "0" : g.replace(/^0+(?=.)/, ""))).join(":")}::/64`;
}
