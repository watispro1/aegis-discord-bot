import { siteBaseUrl } from "../../config/links";
import { layout } from "../layout";

export interface SiteConfig {
  inviteUrl: string;
  supportUrl: string;
  version: string;
  contactEmail: string;
  assetVersion: string;
  /** Site-wide notice shown under the header while /status is not operational (statusBanner.ts). */
  statusBanner?: string;
}

export interface Stats {
  guilds: number;
  users: number;
  commands: number;
  ping: number;
  uptime: number;
}

export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Emit an href only for same-site or http(s) URLs. */
export function safeUrl(url: string): string {
  const value = (url ?? "").trim();
  if (value === "" || value === "#") return "#";
  if (value.startsWith("/")) return escapeHtml(value);
  if (/^https?:\/\//i.test(value)) return escapeHtml(value);
  return "#";
}

export function fmtUptime(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m ${s % 60}s`;
}

export function statusWord(ping: number, online: boolean): { label: string; cls: string } {
  if (!online) return { label: "Offline", cls: "warn" };
  if (ping === 0) return { label: "Connecting", cls: "warn" };
  if (ping < 150) return { label: "Operational", cls: "ok" };
  if (ping < 350) return { label: "Degraded", cls: "warn" };
  return { label: "Unstable", cls: "danger" };
}

export function page(cfg: SiteConfig, opts: {
  title: string;
  description: string;
  path: string;
  body: string;
  ogImage?: string;
  noindex?: boolean;
  omitCanonical?: boolean;
  headExtra?: string;
  scripts?: string;
  /** FAQ items on the page, emitted as FAQPage structured data. */
  faqs?: ReadonlyArray<{ q: string; a: string }>;
}): string {
  const faqData = opts.faqs?.length && !opts.noindex ? jsonLd(faqPageLd(opts.faqs)) : "";
  return layout({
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
    headExtra: (opts.headExtra ?? "") + breadcrumbLd(opts) + faqData,
    scripts: opts.scripts,
    banner: opts.path === "/status" ? "" : cfg.statusBanner,
  });
}

/**
 * BreadcrumbList for every indexable page below the home page (Home > Page),
 * named from the page title without the " | Thalor" suffix. Skipped when the
 * page already supplies its own.
 */
export function breadcrumbLd(opts: { title: string; path: string; noindex?: boolean; headExtra?: string }): string {
  if (opts.path === "/" || opts.noindex || opts.headExtra?.includes("BreadcrumbList")) return "";
  const base = siteBaseUrl();
  const name = opts.title.replace(/\s*\|\s*Thalor\s*$/, "").trim() || opts.path;
  return jsonLd({
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: `${base}/` },
      { "@type": "ListItem", position: 2, name, item: `${base}${opts.path}` },
    ],
  });
}

/** "<p>Yes &amp; no</p>" -> "Yes & no": answer HTML as the plain text search engines expect. */
export function plainAnswer(html: string): string {
  return html
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&rarr;/g, "→")
    .replace(/&rsquo;/g, "’")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

/** schema.org FAQPage for the questions shown in a page's FAQ block. */
export function faqPageLd(items: ReadonlyArray<{ q: string; a: string }>): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: items.map((item) => ({
      "@type": "Question",
      name: plainAnswer(item.q),
      acceptedAnswer: { "@type": "Answer", text: plainAnswer(item.a) },
    })),
  };
}

/** JSON-LD graph injected into a page head. */
export function jsonLd(data: unknown): string {
  return `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, "\\u003c")}</script>`;
}

/* Shared bits */

export function breadcrumb(label: string): string {
  return `<nav class="breadcrumbs" aria-label="Breadcrumb"><a href="/">Home</a><span class="sep">/</span><span>${label}</span></nav>`;
}

/** "Is Thalor really free?" -> "faq-is-thalor-really-free", for linking straight to one answer. */
export function faqId(question: string): string {
  const slug = question.toLowerCase().replace(/&[a-z]+;/g, " ").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60).replace(/-+$/, "");
  return `faq-${slug || "item"}`;
}

export function faqBlock(items: { q: string; a: string }[]): string {
  const seen = new Set<string>();
  const ids = items.map(item => {
    let id = faqId(item.q);
    for (let n = 2; seen.has(id); n++) id = `${faqId(item.q)}-${n}`;
    seen.add(id);
    return id;
  });
  return `<div class="accordion" data-faq>
    ${items.map((item, i) => `<details class="acc" id="${ids[i]}">
      <summary>${escapeHtml(item.q)}</summary>
      <div class="acc-body">${item.a}</div>
    </details>`).join("\n    ")}
  </div>`;
}

/** The closing call to action at the foot of a page: one line, then Add to Discord, the dashboard and the support server. */
export function endNote(cfg: SiteConfig, text: string): string {
  return `<aside class="end-note" aria-label="Get started">
    <p>${text}</p>
    <div class="btn-row">
      <a class="btn" href="${safeUrl(cfg.inviteUrl)}">Add to Discord</a>
      <a class="btn ghost" href="/dashboard">Open dashboard</a>
      ${cfg.supportUrl ? `<a class="btn ghost" href="${safeUrl(cfg.supportUrl)}" rel="noopener noreferrer">Support server</a>` : ""}
    </div>
  </aside>`;
}

/**
 * Discord's slash-command input, as it looks while you fill in options.
 * `opts` are [name, value] pairs.
 */
export function slashInput(name: string, opts: [string, string][]): string {
  return `<div class="dc-input" aria-label="${escapeHtml(`/${name} ${opts.map(([k, v]) => `${k}:${v}`).join(" ")}`)}">
      <span class="dc-cmd">/${escapeHtml(name)}</span>
      ${opts.map(([k, v]) => `<span class="dc-opt"><span class="k">${escapeHtml(k)}</span><span class="v">${escapeHtml(v)}</span></span>`).join("\n      ")}
    </div>`;
}

/**
 * A block of commands you would type into Discord. The Copy button only shows
 * when the client script runs (it needs the clipboard API).
 */
export function cmdBlock(lines: string): string {
  const n = lines.split("\n").filter(l => l.trim()).length;
  const what = n === 1 ? "command" : `${n} commands`;
  return `<div class="code-block"><pre class="block"><code>${escapeHtml(lines)}</code></pre><button class="copy-btn code-copy" type="button" data-js-only data-copy="${escapeHtml(lines)}" data-copy-label="Copied ${what}" aria-label="Copy ${what}">Copy</button></div>`;
}

export interface StatItem {
  label: string;
  /** Already-escaped HTML for the number (may hold a link or a live span). */
  value: string;
  /** Optional escaped note after the number. */
  note?: string;
}

/** A row of headline numbers, in the same strip the changelog uses. */
export function statStrip(items: StatItem[], label: string): string {
  return `<dl class="cl-stats stat-strip stat-n${items.length}" aria-label="${escapeHtml(label)}">
    ${items.map(i => `<div class="cl-stat"><dt>${escapeHtml(i.label)}</dt><dd><strong>${i.value}</strong>${i.note ? `<span>${i.note}</span>` : ""}</dd></div>`).join("\n    ")}
  </dl>`;
}

/** 1234 -> "1,234". */
export function fmtNum(n: number): string {
  return Number.isFinite(n) ? Math.round(n).toLocaleString("en-US") : "0";
}
