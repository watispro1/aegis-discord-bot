/**
 * Public /roadmap page ("What's next"): open work the maintainer has in mind.
 * These are plans, not promises; nothing here has a date. When an item ships
 * it moves to CHANGELOG.md and from ROADMAP to SHIPPED below (marked Shipped,
 * linked to its release); tests/roadmapShipped.test.ts fails if a planned
 * title names a command that already exists.
 */
import { SUPPORT_SERVER_INVITE } from "../layout";
import { type IconId } from "./featuresData";
import { icon, iconSprite } from "./icons";
import { type SiteConfig, breadcrumb, endNote, escapeHtml as esc, page } from "./shared";
import { billingStatusText } from "./billingCopy";

export interface RoadmapItem {
  title: string;
  text: string;
}

/** A former roadmap item that has shipped: what it became and the release that has it. */
export interface ShippedItem {
  title: string;
  text: string;
  /** The slash command (and subcommand or option) it shipped as, e.g. "/gamble slots". */
  command: string;
  /** Version in CHANGELOG.md; links to that release on /changelog. */
  version: string;
}

export interface RoadmapGroup {
  id: string;
  icon: IconId;
  title: string;
  items: RoadmapItem[];
}

export const ROADMAP: RoadmapGroup[] = [
  {
    id: "premium",
    icon: "star",
    title: "Thalor Premium",
    items: [
      { title: "Thalor Premium subscription", text: "A $4.99/month per-server subscription that raises quantitative limits (autoresponders, shop items, ModMail snippets, automod lists, case history and exports, ModMail transcript storage) and adds a Premium badge in /help and the dashboard." },
      { title: "Sold in Discord and on the website", text: `${billingStatusText(false)} No card details are stored by Thalor.` },
    ],
  },
  {
    id: "economy",
    icon: "star",
    title: "Economy",
    items: [
      { title: "Blackjack", text: "A blackjack game for the server economy, with the bet limits and daily loss cap the other games already use." },
    ],
  },
  {
    id: "bot",
    icon: "clock",
    title: "Bot",
    items: [
      { title: "Paging follow-ups", text: "More of the long lists in Discord replies get Prev and Next buttons, and the existing pagers get small consistency fixes." },
      { title: "Richer /status command", text: "The /status bot reply shows the same component breakdown as the public /status page, plus the shard the guild is on." },
      { title: "Scam link blocking", text: "An automod filter fed by a maintained list of known phishing and fake-gift domains, updated without a bot restart." },
    ],
  },
  {
    id: "website",
    icon: "layout",
    title: "Website",
    items: [
      { title: "Legal pages redesign", text: "The terms and privacy policy get the same layout as the rest of the site, with the plain-language summaries kept." },
    ],
  },
  {
    id: "dashboard-roadmap",
    icon: "layout",
    title: "Dashboard",
    items: [
      { title: "Bulk case management", text: "Select multiple cases from the Cases page and act on all of them at once: revoke, export or change the reason." },
      { title: "Mobile dashboard", text: "The dashboard layout adapts better to phone screens, with sticky action bars and swipe-friendly tables." },
      { title: "Notification inbox", text: "Staff can opt in to receive a summary of open modmail threads and pending appeals directly in the dashboard." },
    ],
  },
];

/**
 * Items that were on this roadmap and have shipped. They stay listed for a
 * while, marked Shipped and linked to their release, so nobody looks for them
 * under Planned. Newest first.
 */
export const SHIPPED: ShippedItem[] = [
  { title: "Voice moderation", text: "Disconnect, move, server-mute or server-deafen a member in voice, or move a whole channel at once, with a 60-second Undo and a mod log entry.", command: "/voice", version: "4.10.0" },
  { title: "Snooze keeps the jump link", text: "Snoozing a personal reminder from its DM keeps the link back to the message it was set from.", command: "/remindme snooze", version: "4.9.0" },
  { title: "Anti-nuke protection", text: "Opt-in: spots one account deleting channels or roles, banning or kicking far faster than normal, strips its dangerous roles or times it out, and alerts the log channel.", command: "/antinuke", version: "4.5.0" },
  { title: "Daily quests", text: "Small daily goals that pay out coins: 3 a day, 5 with Thalor Premium.", command: "/quests", version: "4.0.0" },
  { title: "Buy more than one", text: "A quantity option on the shop's buy and sell commands.", command: "/shop buy quantity", version: "3.14.0" },
  { title: "Slots minigame", text: "A slot machine game using the economy's bet limits and daily loss cap.", command: "/gamble slots", version: "3.8.0" },
];

/** Shown under Shipped once Premium is on sale (the Premium group leaves Planned at the same time). */
export const PREMIUM_SHIPPED: ShippedItem = {
  title: "Thalor Premium in Discord and on the website",
  text: "A $4.99/month per-server subscription, bought as a Discord in-app subscription or on the website through Stripe, with billing managed from the server's Premium page.",
  command: "/premium",
  version: "4.1.0",
};

/** The /changelog anchor of a release (same id the changelog page gives it). */
export function changelogAnchor(version: string): string {
  return `/changelog#v${version.replace(/[^\w.-]/g, "")}`;
}

/**
 * The roadmap lists planned work. Once Premium is on sale on Discord (the SKU
 * is configured) it is no longer planned, so its group is left out.
 */
export function renderRoadmap(cfg: SiteConfig, premiumOnSale = false): string {
  const roadmap = premiumOnSale ? ROADMAP.filter(g => g.id !== "premium") : ROADMAP;
  const groups = roadmap.map(g => `<section class="f-cat" id="${g.id}" aria-labelledby="${g.id}-title">
    <h2 id="${g.id}-title"><a class="group-anchor" href="#${g.id}">${esc(g.title)}</a></h2>
    <ul class="f-grid">${g.items.map(i => `<li class="f-card">
      <div class="f-card-head">${icon(g.icon)}<h3>${esc(i.title)}</h3><span class="f-badge">Planned</span></div>
      <p>${esc(i.text)}</p>
    </li>`).join("")}</ul>
  </section>`).join("\n  ");
  const shippedItems = premiumOnSale ? [PREMIUM_SHIPPED, ...SHIPPED] : SHIPPED;
  const shipped = shippedItems.length ? `<section class="f-cat" id="shipped" aria-labelledby="shipped-title">
    <h2 id="shipped-title"><a class="group-anchor" href="#shipped">Shipped</a></h2>
    <p class="faint">Recently moved off this list. Each links to the release that has it.</p>
    <ul class="f-grid">${shippedItems.map(i => `<li class="f-card">
      <div class="f-card-head">${icon("check")}<h3>${esc(i.title)}</h3><span class="f-badge">Shipped</span></div>
      <p>${esc(i.text)} Use <code>${esc(i.command)}</code>. <a href="${changelogAnchor(i.version)}">In ${esc(i.version)}</a>.</p>
    </li>`).join("")}</ul>
  </section>` : "";
  const check: IconId = "check";
  const icons: IconId[] = [...roadmap.map(g => g.icon), ...(shippedItems.length ? [check] : [])];
  const body = `${iconSprite(icons)}
<div class="wrap">
  ${breadcrumb("What's next")}
  <div class="page-head f-head">
    <span class="eyebrow">Roadmap</span>
    <h1>What's next</h1>
    <p class="lead">What we plan to build next. These are plans, not promises, so there are no dates. When something ships, it shows up in <a href="/changelog">What's new</a>.</p>
  </div>
  <nav class="f-nav" aria-label="Roadmap areas"><ul>${roadmap.map(g => `<li><a href="#${g.id}">${esc(g.title)}</a></li>`).join("")}${shipped ? `<li><a href="#shipped">Shipped</a></li>` : ""}</ul></nav>
  ${groups}
  ${shipped}
  ${endNote(cfg, `Have an idea or a request? Ask in the <a href="${SUPPORT_SERVER_INVITE}" rel="noopener noreferrer">support server</a>. To hear when something ships, follow the <a href="/changelog.xml">changelog feed</a>.`)}
</div>`;
  return page(cfg, {
    title: "What's next | Thalor",
    description: "What is planned for the Thalor Discord bot and website. Plans, not promises: shipped work appears in the changelog.",
    path: "/roadmap",
    body,
  });
}
