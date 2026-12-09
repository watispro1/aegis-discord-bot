/**
 * Public /features page: what Thalor does today, by job. Every command it
 * names is looked up in the live command registry (a test fails when one
 * disappears, and another when a command is not covered by any feature), the
 * headline numbers are counted from the registry, and the Free vs Premium
 * table is read from `PREMIUM_LIMITS`. No inline styles or scripts: icons are
 * an in-page SVG sprite referenced with <use href="#...">.
 */
import { PREMIUM_LIMITS, PREMIUM_PRICE_LABEL, num } from "../../config/premium";
import { buildCatalog, catalogStats, getCommand } from "../catalog";
import { commandAnchor } from "./commands";
import { FEATURE_CATEGORIES, HEADLINE, WHY_ROWS, type FeatureCard } from "./featuresData";
import { dashboardExamples } from "./featuresExamples";
import { botShowcase } from "./botReplies";
import { icon, iconSprite } from "./icons";
import { type SiteConfig, breadcrumb, escapeHtml as esc, fmtNum, page, safeUrl, statStrip } from "./shared";

/** Resolves "case view" to its catalog entry; null when the command or subcommand does not exist. */
export function resolveCommandRef(ref: string): { label: string; href: string } | null {
  const [name, ...rest] = ref.trim().split(/\s+/);
  const path = rest.join(" ");
  const cmd = getCommand(name);
  if (!cmd) return null;
  if (path && !cmd.subcommands.some(s => s.path === path)) return null;
  return { label: `/${cmd.name}${path ? ` ${path}` : ""}`, href: `/commands#${commandAnchor(cmd.name, path)}` };
}

/** Every command path the page references, for the drift tests. */
export function featureCommandRefs(): string[] {
  return FEATURE_CATEGORIES.flatMap(c => c.cards.flatMap(card => card.commands));
}

/** Registered commands no feature mentions (operator-only commands are left out on purpose). */
export function uncoveredCommands(): string[] {
  const named = new Set(featureCommandRefs().map(r => r.split(/\s+/)[0]));
  return buildCatalog().filter(c => c.category !== "developer" && !named.has(c.name)).map(c => c.name);
}

function commandChips(refs: string[]): string {
  const items = refs.map(ref => {
    const hit = resolveCommandRef(ref);
    // Commands load at startup; before that (or if one were removed) the name is shown unlinked.
    return hit ? `<li><a href="${esc(hit.href)}"><code>${esc(hit.label)}</code></a></li>` : `<li><code>/${esc(ref)}</code></li>`;
  });
  return `<ul class="feat-cmds" aria-label="Commands">${items.join("")}</ul>`;
}

function featureItem(card: FeatureCard): string {
  return `<li class="feat-item" id="${card.id}">
      <div class="feat-item-head">${icon(card.icon, "f-icon")}<h3>${esc(card.title)}</h3></div>
      <p>${esc(card.text)}</p>
      ${commandChips(card.commands)}
      ${card.dashboard ? `<p class="feat-dash">On the dashboard: <a href="/dashboard">${esc(card.dashboard)}</a></p>` : ""}
    </li>`;
}

function premiumTable(): string {
  const rows = Object.values(PREMIUM_LIMITS).map(l => `<tr><th scope="row">${esc(l.label)}</th><td>${num(l.free)}</td><td>${num(l.premium)}</td></tr>`).join("");
  return `<section class="feat-section" id="premium" aria-labelledby="premium-h">
    <h2 id="premium-h"><a class="group-anchor" href="#premium">Free, with Premium for bigger servers</a></h2>
    <p class="feat-lead">Every feature on this page is free. Thalor Premium (${esc(PREMIUM_PRICE_LABEL)}, in alpha) only raises these limits and adds a badge; nothing is switched off if it lapses.</p>
    <div class="table-wrap"><table class="feat-table"><caption class="visually-hidden">Limits on the free plan and with Premium</caption>
      <thead><tr><th scope="col">Limit</th><th scope="col">Free</th><th scope="col">Premium</th></tr></thead>
      <tbody>${rows}</tbody></table></div>
    <p><a class="text-link" href="/pricing">Pricing and how to subscribe &rarr;</a></p>
  </section>`;
}

export function renderFeatures(cfg: SiteConfig): string {
  const stats = catalogStats();
  const nav = [...FEATURE_CATEGORIES.map(c => [c.id, c.title]), ["premium", "Free & Premium"], ["why", "Why Thalor"], ["replies", "Replies"], ["examples", "Examples"]]
    .map(([id, title]) => `<li><a href="#${id}">${esc(title)}</a></li>`).join("");
  const headline = HEADLINE.map(h => `<li class="feat-hl"><a href="${h.href}">${icon(h.icon, "f-icon lg")}<strong>${esc(h.title)}</strong><span>${esc(h.text)}</span></a></li>`).join("");
  const sections = FEATURE_CATEGORIES.map(c => `<section class="feat-section" id="${c.id}" aria-labelledby="${c.id}-h">
    <h2 id="${c.id}-h"><a class="group-anchor" href="#${c.id}">${esc(c.title)}</a></h2>
    <p class="feat-lead">${esc(c.lead)}</p>
    <ul class="feat-list">${c.cards.map(featureItem).join("")}</ul>
  </section>`).join("\n");
  const why = `<section class="feat-section" id="why" aria-labelledby="why-h">
    <h2 id="why-h"><a class="group-anchor" href="#why">Why Thalor</a></h2>
    <div class="table-wrap"><table class="feat-table"><caption class="visually-hidden">Thalor compared with doing it by hand or other bots</caption>
      <thead><tr><th scope="col">What matters</th><th scope="col">Thalor</th><th scope="col">Elsewhere</th></tr></thead>
      <tbody>${WHY_ROWS.map(([a, b, c]) => `<tr><th scope="row">${esc(a)}</th><td>${esc(b)}</td><td>${esc(c)}</td></tr>`).join("")}</tbody></table></div>
    <p><a class="text-link" href="/why">More on why Thalor &rarr;</a></p>
  </section>`;
  const ctas = `<a class="btn" href="/invite">Add to Discord</a>
      <a class="btn ghost" href="/dashboard">Open the dashboard</a>`;

  const body = `${iconSprite()}
<div class="wrap feat">
  ${breadcrumb("Features")}
  <header class="feat-head">
    <h1>Features</h1>
    <p class="lead">What Thalor does for your server today: moderation with a paper trail, automod, raid response you can undo, an explainable Trust Score, community tools and a web dashboard. Every command below links to its full reference.</p>
    <div class="btn-row">${ctas}</div>
  </header>
  ${statStrip([
    { label: "Slash commands", value: fmtNum(stats.commands), note: `${fmtNum(stats.subcommands)} subcommands` },
    { label: "Feature areas", value: String(FEATURE_CATEGORIES.length) },
    { label: "Price", value: "Free", note: "Premium only raises limits" },
  ], "Thalor in numbers")}
  <ul class="feat-hls" aria-label="Headline features">${headline}</ul>
  <nav class="feat-nav" aria-label="On this page"><ul>${nav}</ul></nav>
  ${sections}
  ${premiumTable()}
  ${why}
  ${botShowcase({ id: "replies", title: "What the replies look like", lead: "Two replies recreated from the real bot. The names are made up; the wording, fields and Trust Score maths are the bot's own." })}
  ${dashboardExamples()}
  <div class="end-note">
    <p>Ready to try it? It works on a test server too.</p>
    <div class="btn-row">
      ${ctas}
      <a class="btn ghost" href="/commands">All commands</a>
      ${cfg.supportUrl ? `<a class="btn ghost" href="${safeUrl(cfg.supportUrl)}" rel="noopener noreferrer">Support server</a>` : ""}
    </div>
  </div>
</div>`;
  return page(cfg, {
    title: "Features | Thalor",
    description: "What the Thalor Discord bot does today: cases, automod, Incident Mode, Trust Score, tickets, ModMail, appeals, an economy beta and a web dashboard.",
    path: "/features",
    body,
  });
}
