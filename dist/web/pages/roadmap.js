"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ROADMAP = void 0;
exports.renderRoadmap = renderRoadmap;
/**
 * Public /roadmap page ("What's next"): open work the maintainer has in mind.
 * These are plans, not promises; nothing here has a date. When an item ships
 * it moves to CHANGELOG.md and comes off this list.
 */
const layout_1 = require("../layout");
const icons_1 = require("./icons");
const shared_1 = require("./shared");
const billingCopy_1 = require("./billingCopy");
exports.ROADMAP = [
    {
        id: "premium",
        icon: "star",
        title: "Premium on Discord",
        items: [
            { title: "Aegis Premium subscription", text: "A $5/month per-server subscription that raises quantitative limits (autoresponders, shop items, ModMail snippets, automod lists, case history and exports, ModMail transcript storage) and adds a Premium badge in /help and the dashboard." },
            { title: "Sold only through Discord", text: `${(0, billingCopy_1.billingStatusText)(false)} No card details are stored by Aegis.` },
        ],
    },
    {
        id: "economy",
        icon: "star",
        title: "Economy",
        items: [
            { title: "Blackjack", text: "A blackjack game for the server economy, with the bet limits and daily loss cap the other games already use." },
            { title: "Daily quests", text: "Small daily goals that pay out coins, so there is a reason to come back beyond the daily claim." },
            { title: "Buy more than one", text: "A quantity option on the shop's buy command, instead of buying the same item one at a time." },
            { title: "Slots minigame", text: "A slot machine game using the economy's existing bet-limit and daily-loss-cap rules." },
        ],
    },
    {
        id: "bot",
        icon: "clock",
        title: "Bot",
        items: [
            { title: "Paging follow-ups", text: "More of the long lists in Discord replies get Prev and Next buttons, and the existing pagers get small consistency fixes." },
            { title: "Snooze keeps the jump link", text: "Snoozing a personal reminder from its DM keeps the link back to the message it was set from." },
            { title: "Richer /status command", text: "The /status bot reply shows the same component breakdown as the public /status page, plus the shard the guild is on." },
        ],
    },
    {
        id: "website",
        icon: "layout",
        title: "Website",
        items: [
            { title: "Legal pages redesign", text: "The terms and privacy policy get the same layout as the rest of the site, with the plain-language summaries kept." },
            { title: "Command changelog", text: "A filtered view of the changelog that shows only entries tagged with added, changed, or fixed commands, one per command." },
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
 * The roadmap lists planned work. Once Premium is on sale on Discord (the SKU
 * is configured) it is no longer planned, so its group is left out.
 */
function renderRoadmap(cfg, premiumOnSale = false) {
    const roadmap = premiumOnSale ? exports.ROADMAP.filter(g => g.id !== "premium") : exports.ROADMAP;
    const groups = roadmap.map(g => `<section class="f-cat" id="${g.id}" aria-labelledby="${g.id}-title">
    <h2 id="${g.id}-title"><a class="group-anchor" href="#${g.id}">${(0, shared_1.escapeHtml)(g.title)}</a></h2>
    <ul class="f-grid">${g.items.map(i => `<li class="f-card">
      <div class="f-card-head">${(0, icons_1.icon)(g.icon)}<h3>${(0, shared_1.escapeHtml)(i.title)}</h3><span class="f-badge">Planned</span></div>
      <p>${(0, shared_1.escapeHtml)(i.text)}</p>
    </li>`).join("")}</ul>
  </section>`).join("\n  ");
    const body = `${(0, icons_1.iconSprite)(roadmap.map(g => g.icon))}
<div class="wrap">
  ${(0, shared_1.breadcrumb)("What's next")}
  <div class="page-head f-head">
    <span class="eyebrow">Roadmap</span>
    <h1>What's next</h1>
    <p class="lead">What we plan to build next. These are plans, not promises, so there are no dates. When something ships, it shows up in <a href="/changelog">What's new</a>.</p>
  </div>
  <nav class="f-nav" aria-label="Roadmap areas"><ul>${roadmap.map(g => `<li><a href="#${g.id}">${(0, shared_1.escapeHtml)(g.title)}</a></li>`).join("")}</ul></nav>
  ${groups}
  ${(0, shared_1.endNote)(cfg, `Have an idea or a request? Ask in the support server or open an <a href="${layout_1.REPO_URL}/issues" rel="noopener noreferrer">issue on GitHub</a>. To hear when something ships, follow the <a href="/changelog.xml">changelog feed</a>.`)}
</div>`;
    return (0, shared_1.page)(cfg, {
        title: "What's next | Aegis",
        description: "What is planned for the Aegis Discord bot and website. Plans, not promises: shipped work appears in the changelog.",
        path: "/roadmap",
        body,
    });
}
