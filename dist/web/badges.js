"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.BADGES = exports.BADGE_CACHE_SECONDS = void 0;
exports.textWidth = textWidth;
exports.badgeSvg = badgeSvg;
exports.statusBadge = statusBadge;
exports.serversBadge = serversBadge;
exports.cached = cached;
exports.registerBadgeRoutes = registerBadgeRoutes;
/** How long a built badge is reused, in the process and by browsers and proxies. */
exports.BADGE_CACHE_SECONDS = 60;
const COLORS = {
    label: "#555",
    ok: "#2ea043",
    warn: "#d29922",
    bad: "#cf222e",
    info: "#0969da",
    idle: "#9f9f9f",
};
const STATE_BADGE = {
    operational: { text: "operational", color: COLORS.ok },
    degraded: { text: "degraded", color: COLORS.warn },
    major_outage: { text: "major outage", color: COLORS.bad },
    maintenance: { text: "maintenance", color: COLORS.info },
};
function xml(s) {
    return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
/** Approximate rendered width of 11px Verdana, the font shields-style badges use. */
function textWidth(s) {
    let w = 0;
    for (const ch of s)
        w += /[ilj.,:;'|!]/.test(ch) ? 3.5 : /[mwMW@]/.test(ch) ? 10 : /[A-Z0-9]/.test(ch) ? 7.5 : 6.5;
    return Math.ceil(w);
}
/** A two-part flat badge: grey label on the left, coloured message on the right. */
function badgeSvg(label, message, color) {
    const safeColor = /^#[0-9a-f]{3,6}$/i.test(color) ? color : COLORS.idle;
    const lw = textWidth(label) + 12;
    const mw = textWidth(message) + 12;
    const w = lw + mw;
    const title = xml(`${label}: ${message}`);
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="20" role="img" aria-label="${title}"><title>${title}</title>` +
        `<linearGradient id="s" x2="0" y2="100%"><stop offset="0" stop-color="#bbb" stop-opacity=".1"/><stop offset="1" stop-opacity=".1"/></linearGradient>` +
        `<clipPath id="r"><rect width="${w}" height="20" rx="3" fill="#fff"/></clipPath>` +
        `<g clip-path="url(#r)"><rect width="${lw}" height="20" fill="${COLORS.label}"/><rect x="${lw}" width="${mw}" height="20" fill="${safeColor}"/><rect width="${w}" height="20" fill="url(#s)"/></g>` +
        `<g fill="#fff" text-anchor="middle" font-family="Verdana,Geneva,DejaVu Sans,sans-serif" font-size="11">` +
        `<text x="${lw / 2}" y="14">${xml(label)}</text><text x="${lw + mw / 2}" y="14">${xml(message)}</text></g></svg>`;
}
function statusBadge(p) {
    const b = STATE_BADGE[p.status] ?? { text: "unknown", color: COLORS.idle };
    return badgeSvg("aegis", b.text, b.color);
}
function serversBadge(p) {
    const n = Math.max(0, Math.round(p.metrics.guilds || 0));
    return badgeSvg("servers", n.toLocaleString("en-US"), COLORS.info);
}
/** Badge paths, for the status page's copy-paste snippets. */
exports.BADGES = [
    { path: "/badge/status.svg", alt: "Aegis status", what: "Overall status: operational, degraded, major outage or maintenance." },
    { path: "/badge/servers.svg", alt: "Aegis servers", what: "How many servers Aegis is in right now." },
];
/** Memoises `load` for `ttlMs`; a failed load is not cached. Concurrent calls after TTL expiry share one in-flight request. */
function cached(load, ttlMs, now = Date.now) {
    let value = null;
    let inFlight = null;
    return async () => {
        if (value && now() - value.at < ttlMs)
            return value.v;
        if (inFlight)
            return inFlight;
        inFlight = load().then(v => {
            value = { at: now(), v };
            return v;
        }).finally(() => { inFlight = null; });
        return inFlight;
    };
}
function registerBadgeRoutes(app, statusPayload) {
    const payload = cached(statusPayload, exports.BADGE_CACHE_SECONDS * 1000);
    const send = (render) => async (_req, res) => {
        let svg;
        try {
            svg = render(await payload());
        }
        catch {
            svg = badgeSvg("aegis", "unknown", COLORS.idle);
        }
        res.setHeader("Cache-Control", `public, max-age=${exports.BADGE_CACHE_SECONDS}, stale-while-revalidate=${exports.BADGE_CACHE_SECONDS * 5}`);
        res.setHeader("X-Robots-Tag", "noindex");
        res.type("image/svg+xml").send(svg);
    };
    app.get("/badge/status.svg", send(statusBadge));
    app.get("/badge/servers.svg", send(serversBadge));
}
