"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.discordAutomodHint = discordAutomodHint;
exports.premiumSetupHint = premiumSetupHint;
exports.onboardingSteps = onboardingSteps;
exports.showGettingStarted = showGettingStarted;
exports.gettingStartedCard = gettingStartedCard;
exports.recentActivityCard = recentActivityCard;
/**
 * The overview's first-run "Get started" card and its "Recent activity" card.
 * Every step's done state is read from saved settings (plus the dashboard's
 * own audit trail for "invite staff"), so the card works without JavaScript:
 * links go to the right page and Dismiss is a plain CSRF-protected form POST.
 * Reuses the overview's checklist styles and moduleKit's pills; no inline
 * styles, scripts or handlers.
 */
const pages_1 = require("../../pages");
const automod_1 = require("../../../services/automod");
const layout_1 = require("./layout");
const moduleKit_1 = require("./moduleKit");
const activity_1 = require("./activity");
const premiumAlpha_1 = require("../../../config/premiumAlpha");
/** An optional line under the checklist offering Discord's own AutoMod rules. Not a counted step. */
function discordAutomodHint(ctx) {
    return `<p class="faint" data-discord-automod-hint>Optional: <a class="text-link" href="/dashboard/${(0, pages_1.escapeHtml)(ctx.guild.id)}/settings/automod#discord-automod">add Discord AutoMod rules</a> that keep blocking spam, slurs and invite links even when Aegis is offline.</p>`;
}
/** An optional line under the checklist pointing to Premium's setup while it is in Alpha. Not a counted step. */
function premiumSetupHint(ctx) {
    if (ctx.premium || !(0, premiumAlpha_1.isPremiumAlpha)() || !(0, premiumAlpha_1.premiumDashboardEnabled)())
        return "";
    return `<p class="faint" data-premium-hint>Optional: <a class="text-link" href="/dashboard/${(0, pages_1.escapeHtml)(ctx.guild.id)}/premium">set up Aegis Premium</a> <span class="theme-beta">${premiumAlpha_1.PREMIUM_ALPHA_LABEL}</span> for higher limits.</p>`;
}
/**
 * The five first-run steps. `audit` is the newest dashboard changes: a change
 * by someone other than the viewer means another staff member has signed in.
 */
function onboardingSteps(guildId, s, audit, viewerId) {
    const b = `/dashboard/${guildId}`;
    const g = s.guild;
    const trust = g.trust;
    return [
        {
            key: "logging", label: "Set a log channel", href: `${b}/settings/logging`,
            done: g.loggingEnabled && Boolean(g.loggingChannelId),
            detail: "So every warn, timeout, kick and ban is recorded where staff can see it.",
        },
        {
            key: "automod", label: "Review automod", href: `${b}/settings/automod`,
            done: (0, automod_1.enabledAutomodRules)(s.automod).length > 0,
            detail: "Turn on the rules that fit your server: spam, invites, links, mass mentions.",
        },
        {
            key: "staff", label: "Set your staff role", href: `${b}/modmail`,
            done: Boolean(g.modmail?.staffRoleId),
            detail: "The role that answers ModMail and can be pinged when members need help.",
        },
        {
            key: "trust", label: "Try /trust user", href: `${b}/trust`,
            done: Boolean(trust && (trust.enabled || trust.preset !== "balanced" || trust.lowTrustRoleId)),
            detail: "Run /trust user on a member in Discord, then pick a preset on the Trust Score page.",
        },
        {
            key: "invite", label: "Invite staff to the dashboard", href: `${b}/activity`,
            done: audit.some(e => e.userId !== viewerId),
            detail: "Anyone with Manage Server can sign in here. Their changes show up in Activity.",
        },
    ];
}
/**
 * Show the card while the server still looks new (no log channel, no automod
 * rules or no cases yet), some step is left, and nobody dismissed it.
 */
function showGettingStarted(s, data, steps) {
    if (!s || s.guild.onboardingDismissed === true)
        return false;
    if (!steps.length || steps.every(st => st.done))
        return false;
    const looksNew = !s.guild.loggingChannelId || (0, automod_1.enabledAutomodRules)(s.automod).length === 0 || data.recentCases.length === 0;
    return looksNew;
}
/** The card. `canDismiss` is false when the data layer can't store the flag. */
function gettingStartedCard(ctx, steps, canDismiss) {
    const g = (0, pages_1.escapeHtml)(ctx.guild.id);
    const done = steps.filter(st => st.done).length;
    const items = steps.map((st, i) => `<li class="${st.done ? "info" : "warn"}" data-step="${(0, pages_1.escapeHtml)(st.key)}" data-done="${st.done ? "true" : "false"}">
        <span class="check-icon" aria-hidden="true">${st.done ? "✓" : i + 1}</span>
        <span><a class="text-link" href="${(0, pages_1.escapeHtml)(st.href)}">${(0, pages_1.escapeHtml)(st.label)}</a> ${st.done ? (0, moduleKit_1.pill)("Done", "ok") : (0, moduleKit_1.pill)("To do", "warn")}<br><span class="muted">${(0, pages_1.escapeHtml)(st.detail)}</span></span>
      </li>`).join("");
    const dismiss = canDismiss
        ? `<form method="post" action="/dashboard/${g}/onboarding/dismiss" class="btn-row">${(0, layout_1.csrfField)(ctx.viewer)}<button class="btn ghost sm" type="submit">Dismiss</button></form>`
        : "";
    return `<section class="panel-card getting-started" aria-labelledby="get-started-h" data-getting-started>
    <h2 id="get-started-h">Get started</h2>
    <p class="muted">${done} of ${steps.length} done. A few steps to get Aegis ready for this server.</p>
    <ul class="checklist">${items}</ul>
    ${discordAutomodHint(ctx)}
    ${premiumSetupHint(ctx)}
    ${dismiss}
  </section>`;
}
/** "Recent activity": the newest dashboard changes with a link to the full log. */
function recentActivityCard(guildId, entries, max = 5) {
    const g = (0, pages_1.escapeHtml)(guildId);
    const list = (entries ?? []).slice(0, max);
    const body = entries === null
        ? `<p class="muted">Recent changes couldn't be loaded right now.</p>`
        : list.length
            ? `<ul class="feed">${list.map(e => `<li>${(0, layout_1.relTime)(e.createdAt)} · <strong>${(0, pages_1.escapeHtml)(e.username)}</strong>: ${(0, pages_1.escapeHtml)((0, activity_1.auditLabel)(e.action))}${e.target ? ` <code class="inline">${(0, pages_1.escapeHtml)(e.target)}</code>` : ""}</li>`).join("")}</ul>`
            : `<p class="muted">No dashboard changes yet. Saves, revokes, appeal decisions and posted panels show up here.</p>`;
    return `<section class="panel-card" aria-labelledby="recent-activity-h" data-recent-activity>
    <h2 id="recent-activity-h">Recent activity</h2>
    ${body}
    <p><a class="text-link" href="/dashboard/${g}/activity">All activity&nbsp;&rarr;</a></p>
  </section>`;
}
