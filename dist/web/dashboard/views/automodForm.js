"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.AUTOMOD_FORM_RULES = void 0;
exports.automodRuleSummary = automodRuleSummary;
exports.listLimitText = listLimitText;
exports.automodForm = automodForm;
const validation_1 = require("../validation");
const premium_1 = require("../../../config/premium");
const form_1 = require("./form");
const pages_1 = require("../../pages");
const moduleKit_1 = require("./moduleKit");
/** The rules on this form, in order: [key, title, what it catches]. */
exports.AUTOMOD_FORM_RULES = [
    ["words", "Blocked words", "Messages containing a word or phrase from your list."],
    ["links", "Links", "Any web link, except domains you allow."],
    ["invites", "Invites", "Invites to other Discord servers."],
    ["mentions", "Mention spam", "Messages that mention too many people or roles."],
    ["spam", "Message spam", "One member posting too many messages too fast."],
    ["duplicates", "Duplicate messages", "The same message sent again and again."],
    ["caps", "Capitals", "Messages that are mostly capital letters."],
    ["emoji", "Emoji and zalgo", "Emoji walls and stacked-mark (zalgo) text."],
];
function actionLabel(value) {
    return form_1.ACTION_OPTIONS.find(a => a.value === value)?.label ?? "Delete the message";
}
/** "Active rules" overview at the top of the form: one pill per rule, linking to its section. */
function automodRuleSummary(f) {
    const on = exports.AUTOMOD_FORM_RULES.filter(([k]) => f.on(`${k}_enabled`));
    const items = exports.AUTOMOD_FORM_RULES.map(([k, title]) => {
        const enabled = f.on(`${k}_enabled`);
        return `<li><a href="#am-${k}">${(0, pages_1.escapeHtml)(title)}</a> ${enabled ? (0, moduleKit_1.pill)("On", "ok") : (0, moduleKit_1.pill)("Off", "off")}${enabled ? ` <span class="faint">${(0, pages_1.escapeHtml)(actionLabel(f.str(`${k}_action`)))}</span>` : ""}</li>`;
    }).join("");
    return `<section class="automod-summary" aria-labelledby="am-sum-h">
    <h2 class="section-title" id="am-sum-h">Active rules <span class="faint">${on.length} of ${exports.AUTOMOD_FORM_RULES.length} on</span></h2>
    ${on.length ? "" : `<p class="callout">No rule is on yet. A good start: turn on <a href="#am-invites">Invites</a> and <a href="#am-spam">Message spam</a>, then save.</p>`}
    <ul class="automod-rule-list">${items}</ul>
    <p class="field-help">This reflects the form as saved. Turn a rule on or off in its section below, then save.</p>
  </section>`;
}
function legend(key) {
    const r = exports.AUTOMOD_FORM_RULES.find(([k]) => k === key);
    return `<legend>${(0, pages_1.escapeHtml)(r[1])}</legend><p class="field-help rule-help">${(0, pages_1.escapeHtml)(r[2])}</p>`;
}
const LIST_ATTRS = ' spellcheck="false" autocapitalize="off"';
/** "up to 500 (1,000 with Premium)" on a free server, "up to 1,000" on a Premium one. */
function listLimitText(key, premium, guildId) {
    const cap = (0, premium_1.num)((0, premium_1.limitValue)(key, premium));
    if (premium)
        return `up to ${cap}`;
    const more = (0, premium_1.num)(premium_1.PREMIUM_LIMITS[key].premium);
    return `up to ${cap} (${guildId ? `<a href="/dashboard/${(0, pages_1.escapeHtml)(guildId)}/premium">${more} with Premium</a>` : `${more} with Premium`})`;
}
function automodForm(f, channels, roles, hidden, premium = false, guildId) {
    return `${automodRuleSummary(f)}
      ${(0, moduleKit_1.helpPanel)("How automod rules work", [
        ["Checks", "Every rule that is on checks each new message from members who are not exempt."],
        ["Actions", "Delete the message, delete and warn, or delete and time out for the length set under Timeout length."],
        ["Exemptions", "Exempt roles and channels skip every rule. Per-rule exemptions further down skip just one."],
        ["Try it", "Use the rule tester at the bottom of this page to check a message before you save."],
    ])}
      <fieldset class="automod-rule" id="am-words">${legend("words")}
        ${f.checkbox("words_enabled", "Filter blocked words")}
        ${f.select("words_action", "When it matches", form_1.ACTION_OPTIONS)}
        ${f.textarea("words_list", "Blocked words", validation_1.AUTOMOD_WORDS_TEXT_MAX, `One word or phrase per line, 2 to ${validation_1.AUTOMOD_WORD_MAX} characters, ${listLimitText("automodWords", premium, guildId)}. Matching ignores case. Same list as <code class="inline">/automod words add</code>.`, LIST_ATTRS)}
      </fieldset>
      <fieldset class="automod-rule" id="am-links">${legend("links")}
        ${f.checkbox("links_enabled", "Filter links")}
        ${f.select("links_action", "When it matches", form_1.ACTION_OPTIONS)}
        ${f.textarea("links_allowedDomains", "Allowed domains", validation_1.ALLOWED_DOMAINS_TEXT_MAX, `One domain per line, ${listLimitText("automodAllowlist", premium, guildId)}. Subdomains pass too, and pasted links are trimmed to their domain. Same list as <code class="inline">/automod links allow</code>.`, LIST_ATTRS)}
      </fieldset>
      <fieldset class="automod-rule" id="am-invites">${legend("invites")}
        ${f.checkbox("invites_enabled", "Filter invites to other Discord servers", "This server's own vanity invite always passes.")}
        ${f.select("invites_action", "When it matches", form_1.ACTION_OPTIONS)}
        ${f.textarea("invites_allowedCodes", "Allowed invites", validation_1.ALLOWED_INVITES_TEXT_MAX, `One invite code or discord.gg link per line, ${listLimitText("automodAllowlist", premium, guildId)}. Codes keep their case. Same list as <code class="inline">/automod invites allow</code>.`, LIST_ATTRS)}
      </fieldset>
      <fieldset class="automod-rule" id="am-mentions">${legend("mentions")}
        ${f.checkbox("mentions_enabled", "Limit mentions per message")}
        ${f.number("mentions_threshold", "Mentions allowed", validation_1.AUTOMOD_BOUNDS.mentions.min, validation_1.AUTOMOD_BOUNDS.mentions.max)}
        ${f.select("mentions_action", "When it matches", form_1.ACTION_OPTIONS)}
      </fieldset>
      <fieldset class="automod-rule" id="am-spam">${legend("spam")}
        ${f.checkbox("spam_enabled", "Limit how fast one member can post")}
        <div class="field-row">
          ${f.number("spam_maxMessages", "Messages", validation_1.AUTOMOD_BOUNDS.spamMessages.min, validation_1.AUTOMOD_BOUNDS.spamMessages.max)}
          ${f.number("spam_windowSeconds", "Within (seconds)", validation_1.AUTOMOD_BOUNDS.spamWindow.min, validation_1.AUTOMOD_BOUNDS.spamWindow.max)}
        </div>
        ${f.select("spam_action", "When it matches", form_1.ACTION_OPTIONS)}
      </fieldset>
      <fieldset class="automod-rule" id="am-duplicates">${legend("duplicates")}
        ${f.checkbox("duplicates_enabled", "Catch the same message sent over and over")}
        <div class="field-row">
          ${f.number("duplicates_maxRepeats", "Identical messages allowed", validation_1.AUTOMOD_BOUNDS.duplicatesRepeats.min, validation_1.AUTOMOD_BOUNDS.duplicatesRepeats.max)}
          ${f.number("duplicates_windowSeconds", "Within (seconds)", validation_1.AUTOMOD_BOUNDS.duplicatesWindow.min, validation_1.AUTOMOD_BOUNDS.duplicatesWindow.max)}
        </div>
        ${f.select("duplicates_action", "When it matches", form_1.ACTION_OPTIONS, "The next identical copy after the limit is acted on.")}
      </fieldset>
      <fieldset class="automod-rule" id="am-caps">${legend("caps")}
        ${f.checkbox("caps_enabled", "Filter messages that are mostly capitals")}
        ${f.number("caps_threshold", "Percentage of capitals", validation_1.AUTOMOD_BOUNDS.caps.min, validation_1.AUTOMOD_BOUNDS.caps.max)}
        ${f.select("caps_action", "When it matches", form_1.ACTION_OPTIONS)}
      </fieldset>
      <fieldset class="automod-rule" id="am-emoji">${legend("emoji")}
        ${f.checkbox("emoji_enabled", "Filter emoji walls")}
        ${f.number("emoji_maxEmoji", "Emoji allowed per message", validation_1.AUTOMOD_BOUNDS.emoji.min, validation_1.AUTOMOD_BOUNDS.emoji.max, "Unicode and custom emoji both count.")}
        ${f.checkbox("emoji_zalgo", "Also catch zalgo text (letters stacked with combining marks)")}
        ${f.select("emoji_action", "When it matches", form_1.ACTION_OPTIONS)}
      </fieldset>
      <fieldset id="am-timeout"><legend>Timeout length</legend>
        ${f.number("timeoutMinutes", "Time out for (minutes)", validation_1.AUTOMOD_BOUNDS.timeout.min, validation_1.AUTOMOD_BOUNDS.timeout.max, `Used by every rule set to "Delete and time out". 1 to ${validation_1.AUTOMOD_BOUNDS.timeout.max} minutes (7 days). Same as <code class="inline">/automod timeout</code>.`)}
      </fieldset>
      <h2 class="section-title">Exemptions</h2>
      <p class="muted">Members with an exempt role, and messages in an exempt channel, skip every automod rule.</p>
      <p class="muted">To exempt a role or channel from one rule only, use <a href="#rx-h">Per-rule exemptions</a> below (or <code class="inline">/automod exempt</code> with <code class="inline">rule:</code>). Saving this form keeps them.</p>
      ${f.multi("exempt_roles", "Exempt roles", (0, form_1.rolePicks)(roles))}
      ${f.multi("exempt_channels", "Exempt channels", (0, form_1.channelPicks)(channels, hidden, f.str("exempt_channels")), "Text and announcement channels are listed. Other channels exempted with /automod stay exempt and show as Unknown.")}`;
}
