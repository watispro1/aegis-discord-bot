"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.escapeHtml = escapeHtml;
exports.safeUrl = safeUrl;
exports.fmtUptime = fmtUptime;
exports.statusWord = statusWord;
exports.page = page;
exports.breadcrumbLd = breadcrumbLd;
exports.jsonLd = jsonLd;
exports.breadcrumb = breadcrumb;
exports.faqBlock = faqBlock;
exports.endNote = endNote;
exports.slashInput = slashInput;
exports.cmdBlock = cmdBlock;
exports.statStrip = statStrip;
exports.fmtNum = fmtNum;
const links_1 = require("../../config/links");
const layout_1 = require("../layout");
function escapeHtml(s) {
    return s
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}
/** Emit an href only for same-site or http(s) URLs. */
function safeUrl(url) {
    const value = (url ?? "").trim();
    if (value === "" || value === "#")
        return "#";
    if (value.startsWith("/"))
        return escapeHtml(value);
    if (/^https?:\/\//i.test(value))
        return escapeHtml(value);
    return "#";
}
function fmtUptime(ms) {
    const s = Math.max(0, Math.floor(ms / 1000));
    const d = Math.floor(s / 86400);
    const h = Math.floor((s % 86400) / 3600);
    const m = Math.floor((s % 3600) / 60);
    if (d > 0)
        return `${d}d ${h}h`;
    if (h > 0)
        return `${h}h ${m}m`;
    return `${m}m ${s % 60}s`;
}
function statusWord(ping, online) {
    if (!online)
        return { label: "Offline", cls: "warn" };
    if (ping === 0)
        return { label: "Connecting", cls: "warn" };
    if (ping < 150)
        return { label: "Operational", cls: "ok" };
    if (ping < 350)
        return { label: "Degraded", cls: "warn" };
    return { label: "Unstable", cls: "danger" };
}
function page(cfg, opts) {
    return (0, layout_1.layout)({
        title: opts.title,
        description: opts.description,
        path: opts.path,
        body: opts.body,
        current: opts.path,
        inviteUrl: cfg.inviteUrl,
        supportUrl: cfg.supportUrl,
        version: cfg.version,
        assetVersion: cfg.assetVersion,
        ogImage: opts.ogImage ?? "/assets/og.png",
        noindex: opts.noindex,
        omitCanonical: opts.omitCanonical,
        headExtra: (opts.headExtra ?? "") + breadcrumbLd(opts),
        scripts: opts.scripts,
    });
}
/**
 * BreadcrumbList for every indexable page below the home page (Home > Page),
 * named from the page title without the " | Aegis" suffix. Skipped when the
 * page already supplies its own.
 */
function breadcrumbLd(opts) {
    if (opts.path === "/" || opts.noindex || opts.headExtra?.includes("BreadcrumbList"))
        return "";
    const base = (0, links_1.siteBaseUrl)();
    const name = opts.title.replace(/\s*\|\s*Aegis\s*$/, "").trim() || opts.path;
    return jsonLd({
        "@context": "https://schema.org",
        "@type": "BreadcrumbList",
        itemListElement: [
            { "@type": "ListItem", position: 1, name: "Home", item: `${base}/` },
            { "@type": "ListItem", position: 2, name, item: `${base}${opts.path}` },
        ],
    });
}
/** JSON-LD graph injected into a page head. */
function jsonLd(data) {
    return `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, "\\u003c")}</script>`;
}
/* Shared bits */
function breadcrumb(label) {
    return `<nav class="breadcrumbs" aria-label="Breadcrumb"><a href="/">Home</a><span class="sep">/</span><span>${label}</span></nav>`;
}
function faqBlock(items) {
    return `<div class="accordion" data-faq>
    ${items.map(item => `<details class="acc">
      <summary>${escapeHtml(item.q)}</summary>
      <div class="acc-body">${item.a}</div>
    </details>`).join("\n    ")}
  </div>`;
}
/** Closing line at the bottom of most pages: one button, no banner. */
function endNote(cfg, text) {
    return `<div class="end-note">
    <p>${text}</p>
    <div class="btn-row">
      <a class="btn" href="${safeUrl(cfg.inviteUrl)}">Add to Discord</a>
      ${cfg.supportUrl ? `<a class="btn ghost" href="${safeUrl(cfg.supportUrl)}" rel="noopener noreferrer">Support server</a>` : ""}
    </div>
  </div>`;
}
/**
 * Discord's slash-command input, as it looks while you fill in options.
 * `opts` are [name, value] pairs.
 */
function slashInput(name, opts) {
    return `<div class="dc-input" aria-label="${escapeHtml(`/${name} ${opts.map(([k, v]) => `${k}:${v}`).join(" ")}`)}">
      <span class="dc-cmd">/${escapeHtml(name)}</span>
      ${opts.map(([k, v]) => `<span class="dc-opt"><span class="k">${escapeHtml(k)}</span><span class="v">${escapeHtml(v)}</span></span>`).join("\n      ")}
    </div>`;
}
/**
 * A block of commands you would type into Discord. The Copy button only shows
 * when the client script runs (it needs the clipboard API).
 */
function cmdBlock(lines) {
    const n = lines.split("\n").filter(l => l.trim()).length;
    const what = n === 1 ? "command" : `${n} commands`;
    return `<div class="code-block"><pre class="block"><code>${escapeHtml(lines)}</code></pre><button class="copy-btn code-copy" type="button" data-js-only data-copy="${escapeHtml(lines)}" data-copy-label="Copied ${what}" aria-label="Copy ${what}">Copy</button></div>`;
}
/** A row of headline numbers, in the same strip the changelog uses. */
function statStrip(items, label) {
    return `<dl class="cl-stats stat-strip stat-n${items.length}" aria-label="${escapeHtml(label)}">
    ${items.map(i => `<div class="cl-stat"><dt>${escapeHtml(i.label)}</dt><dd><strong>${i.value}</strong>${i.note ? `<span>${i.note}</span>` : ""}</dd></div>`).join("\n    ")}
  </dl>`;
}
/** 1234 -> "1,234". */
function fmtNum(n) {
    return Number.isFinite(n) ? Math.round(n).toLocaleString("en-US") : "0";
}
