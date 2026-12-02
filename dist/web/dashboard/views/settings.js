"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.SECTION_TOGGLE_KEY = exports.SECTION_NAV = void 0;
exports.sectionEnabled = sectionEnabled;
exports.canToggle = canToggle;
exports.toggleBody = toggleBody;
exports.renderSettings = renderSettings;
const pages_1 = require("../../pages");
const validation_1 = require("../validation");
const configuration_1 = require("../../../services/configuration");
const ticketTranscript_1 = require("../../../services/ticketTranscript");
const verificationLogic_1 = require("../../../services/verificationLogic");
const layout_1 = require("./layout");
const embedBuilder_1 = require("./embedBuilder");
const automodTest_1 = require("./automodTest");
const automodForm_1 = require("./automodForm");
const automod_1 = require("../../../services/automod");
const automodExemptions_1 = require("./automodExemptions");
const discordAutomodCard_1 = require("./discordAutomodCard");
const starboardTop_1 = require("./starboardTop");
const configuration_2 = require("../../../services/configuration");
const moduleDataCatalog_1 = require("../moduleDataCatalog");
const form_1 = require("./form");
const LOG_CATEGORY_DESCRIPTIONS = {
    modActions: "Warnings, timeouts, kicks, bans, unbans, and automod enforcement actions.",
    memberJoins: "New member joins, account age flags, and invite tracking.",
    memberLeaves: "Member leaves, kicks, and role retention on departure.",
    messageEdits: "Message edit history showing before and after content.",
    messageDeletes: "Deleted messages with author, channel, and content.",
    roleChanges: "Role additions, removals, and permission changes on members.",
    channelEvents: "Channel creation, deletion, rename, and permission override updates.",
    voiceEvents: "Voice channel joins, leaves, moves, and server mute/deafen events.",
};
function sectionForm(section, f, ctx, channels, roles, snapshot, hidden = new Set()) {
    switch (section) {
        case "logging":
            return `${(0, form_1.missingNote)(f.str("loggingChannelId"), channels, "log channel", hidden)}
      <fieldset><legend>Audit log</legend>
        ${f.checkbox("loggingEnabled", "Post moderation and server events to a log channel")}
        ${f.select("loggingChannelId", "Log channel", (0, form_1.channelOptions)(channels, "No channel"), "Aegis needs View Channel, Send Messages and Embed Links there.")}
      </fieldset>
      <fieldset><legend>What to log, and where</legend>
        <p class="field-help">Each event type can go to its own channel. Leave a channel on "Main log channel" to use the one above.</p>
        <div class="log-grid">
        ${validation_1.LOG_CATEGORY_LABELS.map(([key, label]) => `<div class="log-row">
          ${f.checkbox(`cat_${key}`, label, LOG_CATEGORY_DESCRIPTIONS[key] ? (0, pages_1.escapeHtml)(LOG_CATEGORY_DESCRIPTIONS[key]) : undefined)}
          ${f.select(`chan_${key}`, `Channel for ${label.toLowerCase()}`, (0, form_1.channelOptions)(channels, "Main log channel"))}
        </div>`).join("")}
        </div>
      </fieldset>`;
        case "escalation": {
            const rows = Array.from({ length: validation_1.ESCALATION_ROWS }, (_, i) => `
        <fieldset data-escalation-row><legend>Step ${i + 1}</legend>
          <div class="field-row">
            ${f.number(`t_at_${i}`, "At this many warnings", 1, 100)}
            ${f.select(`t_action_${i}`, "Do this", [
                { value: "none", label: "Nothing (unused step)" },
                { value: "timeout", label: "Time out" },
                { value: "kick", label: "Kick" },
                { value: "ban", label: "Ban" },
            ], undefined, " data-escalation-action")}
            ${f.number(`t_duration_${i}`, "Timeout length (minutes)", 1, validation_1.MAX_TIMEOUT_MINUTES, "Only used for time outs.")}
          </div>
        </fieldset>`).join("");
            return `<fieldset><legend>Escalation</legend>
        ${f.checkbox("enabled", "Act automatically when a member reaches a warning count", "A step fires once, when the count is reached exactly. Revoked warnings never count.")}
        ${f.number("warnExpiryDays", "Warnings stop counting after (days)", 0, configuration_1.MAX_WARN_EXPIRY_DAYS, "0 means warnings never expire for escalation. They are still deleted after a year.")}
      </fieldset>
      ${rows}`;
        }
        case "automod":
            return (0, automodForm_1.automodForm)(f, channels, roles, hidden, ctx.premium === true, ctx.guild.id);
        case "welcome": {
            const sample = { username: ctx.viewer.username, serverName: ctx.guild.name, memberCount: ctx.guild.memberCount };
            return `${(0, form_1.missingNote)(f.str("welcomeChannelId"), channels, "welcome channel", hidden)}
      <fieldset><legend>Welcome message</legend>
        ${f.checkbox("welcomeEnabled", "Post a message when someone joins")}
        ${f.select("welcomeChannelId", "Channel", (0, form_1.channelOptions)(channels, "No channel"))}
        ${f.textarea("welcomeMessage", "Message", validation_1.WELCOME_MESSAGE_MAX, `Placeholders: <code class="inline">{user}</code> mentions them, <code class="inline">{username}</code>, <code class="inline">{server}</code>, <code class="inline">{count}</code> is the member count.`, ` data-welcome-input data-sample-user="${(0, pages_1.escapeHtml)(sample.username)}" data-sample-server="${(0, pages_1.escapeHtml)(sample.serverName)}" data-sample-count="${sample.memberCount}"`)}
        <p class="field-help" id="welcome-preview-label">Preview, with you as the new member:</p>
        <div class="preview" data-welcome-preview aria-live="polite" aria-labelledby="welcome-preview-label">${(0, pages_1.escapeHtml)((0, validation_1.welcomePreview)(f.str("welcomeMessage"), sample))}</div>
      </fieldset>
      <fieldset><legend>Embed</legend>
        ${f.checkbox("we_on", "Send an embed with the welcome message", "Build it below; the preview updates as you type.")}
      </fieldset>
      ${(0, embedBuilder_1.embedBuilder)(f, "we_", { legend: "Welcome embed", sample: templateSample(ctx), contentKey: "welcomeMessage" })}
      <fieldset><legend>Join role</legend>
        ${(0, form_1.rolePickerEmptyNote)(roles)}
        ${f.select("welcomeRoleId", "Give new members this role", (0, form_1.roleOptions)(roles, "No role"), form_1.ROLE_PICKER_HELP)}
      </fieldset>`;
        }
        case "goodbye":
            return `${(0, form_1.missingNote)(f.str("goodbyeChannelId"), channels, "goodbye channel", hidden)}
      <fieldset><legend>Goodbye message</legend>
        ${f.checkbox("goodbyeEnabled", "Post a message when someone leaves", "Nobody is pinged: {user} shows their name as plain text.")}
        ${f.select("goodbyeChannelId", "Channel", (0, form_1.channelOptions)(channels, "No channel"))}
        ${f.textarea("goodbyeMessage", "Message", configuration_2.GOODBYE_MESSAGE_MAX, "Leave blank to send only the embed.")}
        ${f.checkbox("ge_on", "Send an embed with it")}
      </fieldset>
      ${(0, embedBuilder_1.embedBuilder)(f, "ge_", { legend: "Goodbye embed", sample: { ...templateSample(ctx), user: ctx.viewer.username }, contentKey: "goodbyeMessage" })}`;
        case "tickets":
            return `${(0, form_1.missingNote)(f.str("logChannelId"), channels, "transcript channel", hidden)}
      <fieldset><legend>Transcripts</legend>
        ${f.checkbox("transcriptLogging", "Post a transcript to a staff channel when a ticket closes", "The member who opened the ticket also gets one by DM if their DMs are open.")}
        ${f.select("logChannelId", "Transcript channel", (0, form_1.channelOptions)(channels, "No channel"))}
      </fieldset>
      <fieldset><legend>Auto-close</legend>
        ${f.number("autoCloseHours", "Close a ticket after this many hours without messages", 0, ticketTranscript_1.MAX_TICKET_AUTOCLOSE_HOURS, "0 turns auto-close off.")}
      </fieldset>
      <p class="muted">The ticket panel itself is posted with <code class="inline">/ticket setup</code>.</p>`;
        case "verification":
            if (!snapshot.verification) {
                return (0, layout_1.emptyState)("Verification is not set up yet.", `New members need a panel to click before verification can work. Post it from the Panels page, or run <code class="inline">/verify setup</code> in Discord. After that you can change the settings here.`, { label: "Post the verification panel", href: `/dashboard/${ctx.guild.id}/panels#verification` }, { icon: "✓" });
            }
            return `${(0, form_1.missingNote)(f.str("verifiedRoleId"), roles, "verified role")}
      <fieldset><legend>Verification</legend>
        ${f.checkbox("enabled", "Verification is on")}
        ${(0, form_1.rolePickerEmptyNote)(roles)}
        ${f.select("verifiedRoleId", "Role given after verifying", (0, form_1.roleOptions)(roles, null), `${form_1.ROLE_PICKER_HELP} The saved role can be kept even if it is above yours.`)}
        ${f.select("type", "Challenge", [
                { value: "button", label: "Button: one click" },
                { value: "captcha", label: "Captcha: a short sum to solve" },
            ], "Changing this takes effect on the next click; the posted panel does not need re-posting.")}
        ${f.number("kickUnverifiedMinutes", "Kick members who have not verified after (minutes)", 0, verificationLogic_1.MAX_KICK_UNVERIFIED_MINUTES, "0 turns auto-kick off. Applies to members who join after you save.")}
      </fieldset>
      ${snapshot.verification.channelId && hidden.has(snapshot.verification.channelId) ? (0, form_1.hiddenChannelNote)(snapshot.verification.channelId, "verification panel channel") : ""}
      <p class="muted">The panel is in ${snapshot.verification.channelId ? `<code class="inline">#${(0, pages_1.escapeHtml)(channels.find(c => c.id === snapshot.verification?.channelId)?.name ?? snapshot.verification.channelId)}</code>` : "an unknown channel"}. To move it or change its text, <a href="/dashboard/${(0, pages_1.escapeHtml)(ctx.guild.id)}/panels#verification">post it again from Panels</a>.</p>`;
        case "starboard":
            return `${(0, form_1.missingNote)(f.str("channelId"), channels, "starboard channel", hidden)}
      <fieldset><legend>Starboard</legend>
        ${f.checkbox("enabled", "Starboard is on")}
        ${f.select("channelId", "Starboard channel", (0, form_1.channelOptions)(channels, "No channel"))}
        ${f.text("emoji", "Emoji that stars a message", 64, `One emoji such as ⭐ or 🌟, or a custom emoji written as <code class="inline">&lt;:name:id&gt;</code>. Same as <code class="inline">/starboard emoji</code>.`, ' spellcheck="false" autocapitalize="off"')}
        ${f.number("threshold", "Reactions needed", 1, 100)}
        ${f.checkbox("selfStar", "Count the author's own star")}
      </fieldset>
      <h2 class="section-title">Ignored</h2>
      <p class="muted">Messages in ignored channels, or from members with an ignored role, are never posted to the starboard.</p>
      ${f.multi("ignoredChannels", "Ignored channels", (0, form_1.channelPicks)(channels, hidden, f.str("ignoredChannels")))}
      ${f.multi("ignoredRoles", "Ignored roles", (0, form_1.rolePicks)(roles))}
      <h2 class="section-title">Flagged media</h2>
      <p class="muted">Discord marks some images as explicit, gore or self-harm. This setting covers every repost Aegis makes: the starboard, ModMail relays and ticket transcripts. Age-restricted channels get the media as usual.</p>
      <fieldset><legend>Flagged media</legend>
        ${f.checkbox("mediaSafetyEnabled", "Keep flagged media out of reposts", "Applies to the whole server. Same as <code class=\"inline\">/config media-safety</code>.")}
        ${f.select("mediaSafetyMode", "Instead of the media, show", [
                { value: "placeholder", label: "A note saying it was hidden, with no link" },
                { value: "spoiler", label: "A link behind a spoiler, marked as flagged" },
            ], "Spoiler mode treats explicit, gore and self-harm the same way.")}
      </fieldset>`;
    }
}
/** Which sidebar entry each settings section belongs to. */
exports.SECTION_NAV = {
    logging: "logging", escalation: "moderation", automod: "automod", welcome: "welcome", goodbye: "welcome",
    tickets: "tickets", verification: "verification", starboard: "starboard",
};
/** The page title each section shows (module names, as in the sidebar). */
const PAGE_TITLES = {
    logging: "Logging", escalation: "Escalation", automod: "Automod", welcome: "Welcome & Goodbye", goodbye: "Welcome & Goodbye",
    tickets: "Tickets", verification: "Verification", starboard: "Starboard",
};
function templateSample(ctx) {
    return { user: `@${ctx.viewer.username}`, username: ctx.viewer.username, server: ctx.guild.name, memberCount: ctx.guild.memberCount };
}
/** Whether the module behind a section is switched on (null: it has no single switch). */
function sectionEnabled(section, s) {
    switch (section) {
        case "logging": return s.guild.loggingEnabled;
        case "escalation": return s.guild.escalation.enabled;
        case "automod": return automod_1.AUTOMOD_RULE_KEYS.some(key => s.automod[key]?.enabled === true);
        case "welcome": return s.guild.welcomeEnabled;
        case "goodbye": return s.guild.goodbyeEnabled === true;
        case "verification": return s.verification?.enabled ?? false;
        case "starboard": return s.starboard.enabled;
        case "tickets": return null;
    }
}
/** The form field that switches each section's module on or off (none: no single switch). */
exports.SECTION_TOGGLE_KEY = {
    logging: "loggingEnabled", escalation: "enabled", welcome: "welcomeEnabled", goodbye: "goodbyeEnabled", verification: "enabled", starboard: "enabled",
};
/** Catalog key behind each section (for icon, description and command). */
const SECTION_MODULE = {
    logging: "logging", escalation: "moderation", automod: "automod", welcome: "welcome", goodbye: "goodbye",
    tickets: "tickets", verification: "verification", starboard: "starboard",
};
/** Whether the header switch can be shown for this section (it has one switch, and something saved to flip). */
function canToggle(section, s) {
    return Boolean(exports.SECTION_TOGGLE_KEY[section]) && !(section === "verification" && !s.verification);
}
/**
 * The header switch posts only `_toggle=on|off` (plus CSRF) to the normal
 * section POST. This turns that into a full form body: the saved settings
 * with only the module switch changed, so it goes through the same
 * validation and save as the main form, works without JavaScript, and never
 * submits unsaved edits. Any other body is returned unchanged.
 */
function toggleBody(section, body, s) {
    const want = body?._toggle;
    const key = exports.SECTION_TOGGLE_KEY[section];
    if ((want !== "on" && want !== "off") || !key || !canToggle(section, s))
        return body;
    const v = (0, form_1.settingsValues)(section, s);
    v[key] = want === "on";
    const out = { _csrf: body._csrf };
    const multi = new Set(form_1.MULTI_FIELDS[section] ?? []);
    for (const [name, value] of Object.entries(v)) {
        if (value === false)
            continue;
        if (value === true)
            out[name] = "on";
        else
            out[name] = multi.has(name) ? value.split(",").filter(Boolean) : value;
    }
    return out;
}
function moduleHeader(section, s, base, ctx) {
    const on = sectionEnabled(section, s);
    const meta = (0, moduleDataCatalog_1.moduleMeta)(SECTION_MODULE[section]);
    const dash = base.replace(/\/settings$/, "");
    const tabs = section === "welcome" || section === "goodbye"
        ? `<nav class="tabs" aria-label="Welcome and goodbye"><a href="${base}/welcome"${section === "welcome" ? ' aria-current="page"' : ""}>Welcome</a><a href="${base}/goodbye"${section === "goodbye" ? ' aria-current="page"' : ""}>Goodbye</a></nav>`
        : "";
    const switchable = canToggle(section, s);
    const label = section === "goodbye" ? "Goodbye" : section === "welcome" ? "Welcome" : PAGE_TITLES[section];
    const toggle = switchable && on !== null
        ? `<form class="mod-toggle-form" method="post" action="${base}/${section}" data-module-toggle>
        ${(0, layout_1.csrfField)(ctx.viewer)}<input type="hidden" name="_toggle" value="${on ? "off" : "on"}">
        <button class="mod-toggle" type="submit" role="switch" aria-checked="${on ? "true" : "false"}" title="${on ? "Turn off" : "Turn on"} and save"><span class="mod-toggle-track" aria-hidden="true"></span><span>${on ? `Turn ${(0, pages_1.escapeHtml)(label.toLowerCase())} off` : `Turn ${(0, pages_1.escapeHtml)(label.toLowerCase())} on`}</span></button>
      </form>`
        : "";
    const extra = section === "escalation"
        ? `<p class="muted">Cases are on the <a href="${dash}/cases">Cases</a> page; appeals on <a href="${dash}/appeals">Appeals</a>.</p>`
        : section === "tickets"
            ? `<p class="muted">Post or move the ticket panel from <a href="${dash}/panels#tickets">Role panels &amp; panels</a>.</p>`
            : "";
    const notSetUp = section === "verification" && !s.verification;
    const status = on === null ? "Always available." : on ? "Aegis is using this module." : notSetUp ? "Post the verification panel to set it up." : switchable ? "Switched off. Use the switch to turn it on." : "Turn it on below, then save.";
    return `${tabs}<div class="module-head mod-head" data-module-head>
    <span class="mod-icon" aria-hidden="true">${(0, pages_1.escapeHtml)(meta.icon)}</span>
    <div class="mod-head-text">
      <div class="mod-head-line">${on === null ? `<span class="status-pill neutral">Available</span>` : notSetUp ? (0, layout_1.moduleStatus)(false, "Not set up") : (0, layout_1.moduleStatus)(on)}<span class="muted">${status}</span></div>
      ${meta.description ? `<p class="mod-head-desc">${(0, pages_1.escapeHtml)(meta.description)}</p>` : ""}
      <p class="mod-head-links">${meta.command ? `<a href="${(0, pages_1.escapeHtml)((0, moduleDataCatalog_1.moduleDocsHref)(SECTION_MODULE[section]))}">Docs: <code class="inline">${(0, pages_1.escapeHtml)(meta.command)}</code></a>` : `<a href="/docs">Docs</a>`}<a href="${dash}">Back to overview</a></p>
    </div>
    ${toggle}
  </div>${extra}`;
}
function renderSettings(cfg, ctx, section, snapshot, state, channels, roles, noticeCode, hiddenChannelIds = new Set(), automodTest = null, ruleExemptions = null, starboardTop = null, discordAutomod = null) {
    const g = ctx.guild;
    const base = `/dashboard/${(0, pages_1.escapeHtml)(g.id)}/settings`;
    const f = new form_1.Form(state);
    if (section === "verification")
        f.require("verifiedRoleId");
    if (section === "starboard")
        f.require("emoji", "threshold");
    if (section === "escalation")
        f.require("warnExpiryDays");
    if (section === "tickets")
        f.require("autoCloseHours");
    const errorKeys = Object.keys(state.errors);
    const summary = errorKeys.length
        ? `<div class="error-summary" role="alert" tabindex="-1" data-error-summary>
      <h2>Nothing was saved. Fix ${errorKeys.length === 1 ? "this" : "these"} first:</h2>
      <ul>${errorKeys.map(k => `<li><a href="#f-${(0, pages_1.escapeHtml)(k)}">${(0, pages_1.escapeHtml)(state.errors[k])}</a></li>`).join("")}</ul>
    </div>`
        : "";
    const canSave = !(section === "verification" && !snapshot.verification);
    return (0, layout_1.shell)(cfg, {
        title: `${PAGE_TITLES[section]}, ${g.name}`,
        path: `${base}/${section}`,
        viewer: ctx.viewer,
        guild: ctx,
        active: exports.SECTION_NAV[section],
        body: `${(0, layout_1.head)(PAGE_TITLES[section], (0, pages_1.escapeHtml)(layout_1.PAGE_LEADS[exports.SECTION_NAV[section]] ?? ""), [["Servers", "/dashboard"], [g.name, `/dashboard/${g.id}`], [PAGE_TITLES[section], null]])}
  ${moduleHeader(section, snapshot, base, ctx)}
  ${(0, layout_1.notice)(noticeCode)}
  ${summary}
  ${section === "escalation" ? "" : (0, form_1.channelPickerEmptyNote)(channels, hiddenChannelIds)}
  <form class="dash-form mod-settings${section === "welcome" || section === "goodbye" ? " wide" : ""}" method="post" action="${base}/${section}" novalidate data-track-changes>
    ${(0, layout_1.csrfField)(ctx.viewer)}
    ${sectionForm(section, f, ctx, channels, roles, snapshot, hiddenChannelIds)}
    ${canSave ? `<button class="btn" type="submit" data-save-button>Save ${validation_1.SECTION_TITLES[section].toLowerCase()} settings</button>` : ""}
  </form>
  ${section === "automod" ? (0, automodExemptions_1.ruleExemptionsPanel)(ctx, (0, automod_1.normalizeAutomodConfig)(snapshot.automod.guildId, snapshot.automod), roles, channels, hiddenChannelIds, ruleExemptions) : ""}
  ${section === "automod" ? (0, discordAutomodCard_1.discordAutomodCard)(ctx, discordAutomod) : ""}
  ${section === "automod" ? (0, automodTest_1.automodTestPanel)(ctx, automodTest) : ""}
  ${section === "starboard" && starboardTop ? (0, starboardTop_1.starboardTopPanel)(ctx, starboardTop, channels) : ""}`,
    });
}
