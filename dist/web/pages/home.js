"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.renderFeatures = exports.HOME_FEATURE_LINKS = void 0;
exports.renderHome = renderHome;
const links_1 = require("../../config/links");
const catalog_1 = require("../catalog");
const changelog_1 = require("../changelog");
const content_1 = require("../content");
const featuresData_1 = require("./featuresData");
const icons_1 = require("./icons");
const botReplies_1 = require("./botReplies");
const layout_1 = require("../layout");
const shared_1 = require("./shared");
/* Home */
/** Where each home feature row points on /features, and its icon. Kept honest by a test. */
exports.HOME_FEATURE_LINKS = {
    moderation: { anchor: "actions", icon: "gavel" },
    automod: { anchor: "filters", icon: "filter" },
    trustscore: { anchor: "trust-score", icon: "gauge" },
    appeal: { anchor: "appeals", icon: "mail" },
    watchlist: { anchor: "notes", icon: "eye" },
    modreport: { anchor: "reports", icon: "chart" },
    logging: { anchor: "logging", icon: "pulse" },
    tickets: { anchor: "tickets-card", icon: "ticket" },
    verification: { anchor: "verification", icon: "shield" },
    community: { anchor: "engage", icon: "star" },
    automation: { anchor: "automation", icon: "clock" },
};
/** First "In short" bullet of the newest release, as plain text, for the hero's "New" line. */
function newestLine() {
    const r = (0, changelog_1.getReleases)().find(x => x.date);
    if (!r)
        return null;
    const first = r.summary[0] ?? r.notes[0] ?? "";
    const text = first.replace(/<[^>]*>/g, "").replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"').trim();
    return { id: r.id, version: r.version, text };
}
function renderHome(cfg, stats, online) {
    const st = (0, shared_1.statusWord)(stats.ping, online);
    const cs = (0, catalog_1.catalogStats)();
    const latest = newestLine();
    const featureCards = content_1.features.map(f => {
        const link = exports.HOME_FEATURE_LINKS[f.id] ?? { anchor: "", icon: "shield" };
        const href = link.anchor ? `/features#${link.anchor}` : "/features";
        const docs = `/docs#${f.docs ?? f.id}`;
        return `<li class="home-feature">
        <div class="home-feature-head">${(0, icons_1.icon)(link.icon)}<h3><a href="${href}">${(0, shared_1.escapeHtml)(f.title)}</a></h3></div>
        <p><strong>${(0, shared_1.escapeHtml)(f.outcome)}</strong></p>
        <p class="home-feature-start"><span class="faint">Try</span> <code>${(0, shared_1.escapeHtml)(f.start)}</code> <a class="faint" href="${docs}">How it works<span class="visually-hidden">: ${(0, shared_1.escapeHtml)(f.title)}</span></a></p>
      </li>`;
    }).join("\n      ");
    const steps = content_1.quickstart.map((s, i) => `<li class="home-step">
        <span class="home-step-n" aria-hidden="true">${i + 1}</span>
        <div>
          <h3>${(0, shared_1.escapeHtml)(s.title)}</h3>
          <p>${s.body}</p>
          ${s.cmd ? (0, shared_1.cmdBlock)(s.cmd) : ""}
        </div>
      </li>`).join("\n      ");
    const healthy = st.cls === "ok";
    const body = `${(0, icons_1.iconSprite)()}
<div class="wrap">
  <section class="hero home-hero" aria-labelledby="hero-title">
    <div class="home-hero-text">
      <a class="live-pill" href="/status">
        <span class="dot${healthy ? "" : " danger"}" data-status-dot aria-hidden="true"></span>
        <span data-status-state>${(0, shared_1.escapeHtml)(st.label)}</span>
        <span class="live-pill-sep" aria-hidden="true">·</span>
        <span>in <span data-live="guilds">${(0, shared_1.fmtNum)(stats.guilds)}</span> ${stats.guilds === 1 ? "server" : "servers"}</span>
        <span class="live-pill-sep" aria-hidden="true">·</span>
        <span>up <span data-uptime-from="${Math.max(0, Math.floor(stats.uptime))}">${(0, shared_1.escapeHtml)((0, shared_1.fmtUptime)(stats.uptime))}</span></span>
      </a>
      <p class="eyebrow">Free Discord moderation bot</p>
      <h1 id="hero-title">Keep your Discord server safe and friendly.</h1>
      <p class="lead">Aegis helps your mods warn, mute and ban rule-breakers, stops spam on its own, and keeps a record of everything. You set it up with slash commands, or in the web dashboard.</p>
      <div class="btn-row">
        <a class="btn" href="${(0, shared_1.safeUrl)(cfg.inviteUrl)}">Add to Discord</a>
        <a class="btn ghost" href="/dashboard">Open dashboard</a>
      </div>
      <p class="home-sub"><a href="/commands">See all ${cs.commands} commands</a> <span aria-hidden="true">·</span> <a href="/docs#quickstart">Setup guide</a></p>
      <ul class="home-assurances" aria-label="Good to know">
        <li>${(0, icons_1.icon)("check", "f-icon sm")}Free, nothing locked</li>
        <li>${(0, icons_1.icon)("check", "f-icon sm")}No Administrator permission</li>
        <li>${(0, icons_1.icon)("check", "f-icon sm")}Records deleted after a year</li>
      </ul>
      ${latest ? `<p class="home-new"><span class="home-new-tag">New in ${(0, shared_1.escapeHtml)(latest.version)}</span> ${(0, shared_1.escapeHtml)(latest.text)} <a href="/changelog#${(0, shared_1.escapeHtml)(latest.id)}">What's new</a></p>` : ""}
    </div>

    <div class="hero-aside">
      <div class="dc" role="img" aria-label="Example: a moderator runs /warn and Aegis replies with the warning details">
        <div class="dc-bar"><span aria-hidden="true">#</span><b>mod-chat</b></div>
        <div class="dc-body">
          <div class="dc-msg">
            <div class="dc-avatar bot" aria-hidden="true">A</div>
            <div>
              <div class="dc-used">@sam used <code>/warn</code></div>
              <div class="dc-name">Aegis<span class="dc-tag">BOT</span><small>Today at 21:14</small></div>
              <div class="dc-embed yellow">
                <div class="dc-embed-title">Warning issued: medium severity</div>
                <div class="dc-fields">
                  <div class="dc-field"><b>User</b>@quickcash99</div>
                  <div class="dc-field"><b>Moderator</b>sam</div>
                  <div class="dc-field"><b>Total warnings</b>2 on record</div>
                </div>
                <div class="dc-field dc-reason"><b>Reason</b>Posting invite links in #general</div>
              </div>
            </div>
          </div>
        </div>
        ${(0, shared_1.slashInput)("trust user", [["user", "@quickcash99"]])}
      </div>
      <p class="hero-caption">Example reply. The names are made up.</p>
    </div>
  </section>
</div>

<section class="section" aria-labelledby="what-title">
  <div class="wrap">
    <div class="section-head">
      <h2 id="what-title">What Aegis does</h2>
      <p>Pick the parts you need. Everything is free. <a href="/features">See every feature</a>.</p>
    </div>
    <ul class="home-features">
      ${featureCards}
    </ul>
  </div>
</section>

<section class="section" aria-labelledby="setup-title">
  <div class="wrap home-setup">
    <div class="section-head">
      <h2 id="setup-title">Set it up in five minutes</h2>
      <p>Four steps. The <a href="/docs#quickstart">setup guide</a> has more detail.</p>
    </div>
    <ol class="home-steps">
      ${steps}
    </ol>
    <p class="home-tip"><strong>Tip:</strong> Aegis can only act on members whose top role is below its own. In Server Settings, drag the Aegis role above the roles it should moderate.</p>
  </div>
</section>

<div class="section"><div class="wrap">
  ${(0, botReplies_1.botShowcase)({ id: "proof", title: "See what it looks like", lead: "Two real replies, recreated with made-up names: a Trust Score that explains itself, and Incident Mode during a raid." })}
</div></div>

<section class="section" aria-labelledby="faq-title">
  <div class="wrap">
    <div class="section-head">
      <h2 id="faq-title">Questions</h2>
      <p>More answers in the <a href="/docs">guides</a>, or ask in the support server. Curious why it works this way? Read <a href="/why">Why Aegis</a>.</p>
    </div>
    ${(0, shared_1.faqBlock)(content_1.faqs)}
    ${(0, shared_1.endNote)(cfg, `By adding Aegis you accept the <a href="/terms">terms</a> and <a href="/privacy">privacy policy</a>.`)}
  </div>
</section>`;
    return (0, shared_1.page)(cfg, {
        title: "Aegis: a free Discord moderation bot",
        description: "Aegis is a free Discord bot that helps you warn, mute and ban rule-breakers, stop spam automatically and keep a record of everything.",
        path: "/",
        body,
        headExtra: (0, shared_1.jsonLd)({
            "@context": "https://schema.org",
            "@graph": [
                {
                    "@type": "SoftwareApplication",
                    name: "Aegis",
                    applicationCategory: "SocialNetworkingApplication",
                    operatingSystem: "Discord",
                    description: "A Discord moderation bot: cases, automod, ban appeals, tickets, verification and logging, configured with slash commands.",
                    softwareVersion: cfg.version,
                    url: `${(0, links_1.siteBaseUrl)()}/`,
                    offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
                    // Proprietary, all rights reserved: the licence is the LICENSE file, not an open-source licence.
                    license: `${layout_1.REPO_URL}/blob/main/LICENSE`,
                    featureList: [...new Set([...featuresData_1.HEADLINE.map(h => h.title), ...content_1.features.map(f => f.title), ...featuresData_1.FEATURE_CATEGORIES.flatMap(c => c.cards.map(card => card.title))])],
                },
                {
                    "@type": "BreadcrumbList",
                    itemListElement: [
                        { "@type": "ListItem", position: 1, name: "Home", item: `${(0, links_1.siteBaseUrl)()}/` },
                    ],
                },
            ],
        }),
    });
}
/* The /features page lives in features.ts. */
var features_1 = require("./features");
Object.defineProperty(exports, "renderFeatures", { enumerable: true, get: function () { return features_1.renderFeatures; } });
