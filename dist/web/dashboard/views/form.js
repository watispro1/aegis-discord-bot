"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ACTION_OPTIONS = exports.ROLE_PICKER_HELP = exports.Form = exports.SEARCHABLE_OPTIONS = exports.MULTI_FIELDS = void 0;
exports.settingsValues = settingsValues;
exports.submittedValues = submittedValues;
exports.pickTools = pickTools;
exports.channelOptions = channelOptions;
exports.roleOptions = roleOptions;
exports.rolePickerEmptyNote = rolePickerEmptyNote;
exports.channelPicks = channelPicks;
exports.rolePicks = rolePicks;
exports.channelPickerEmptyNote = channelPickerEmptyNote;
exports.hiddenChannelNote = hiddenChannelNote;
exports.missingNote = missingNote;
const pages_1 = require("../../pages");
const embedBuilder_1 = require("./embedBuilder");
const logCategories_1 = require("../../../services/logCategories");
const automod_1 = require("../../../services/automod");
const mediaSafety_1 = require("../../../services/mediaSafety");
const validation_1 = require("../validation");
/** Flatten the stored settings into form field values. */
function settingsValues(section, s) {
    switch (section) {
        case "logging": {
            const v = { loggingEnabled: s.guild.loggingEnabled, loggingChannelId: s.guild.loggingChannelId ?? "" };
            for (const [key] of validation_1.LOG_CATEGORY_LABELS) {
                v[`cat_${key}`] = (0, logCategories_1.isLogCategoryOn)(s.guild.logCategories, key);
                v[`chan_${key}`] = s.guild.logChannels?.[key] ?? "";
            }
            return v;
        }
        case "escalation": {
            const v = { enabled: s.guild.escalation.enabled, warnExpiryDays: String(s.guild.escalation.warnExpiryDays ?? 0) };
            s.guild.escalation.thresholds.slice(0, validation_1.ESCALATION_ROWS).forEach((t, i) => {
                v[`t_at_${i}`] = String(t.atWarnings);
                v[`t_action_${i}`] = t.action;
                v[`t_duration_${i}`] = t.durationMinutes ? String(t.durationMinutes) : "";
            });
            return v;
        }
        case "automod": {
            // Normalised so a snapshot saved before a rule existed still shows its defaults.
            const a = (0, automod_1.normalizeAutomodConfig)(s.automod.guildId, s.automod);
            return {
                words_enabled: a.words.enabled, words_action: a.words.action,
                links_enabled: a.links.enabled, links_action: a.links.action,
                invites_enabled: a.invites.enabled, invites_action: a.invites.action,
                mentions_enabled: a.mentions.enabled, mentions_action: a.mentions.action, mentions_threshold: String(a.mentions.threshold),
                spam_enabled: a.spam.enabled, spam_action: a.spam.action, spam_maxMessages: String(a.spam.maxMessages), spam_windowSeconds: String(a.spam.windowSeconds),
                duplicates_enabled: a.duplicates.enabled, duplicates_action: a.duplicates.action,
                duplicates_maxRepeats: String(a.duplicates.maxRepeats), duplicates_windowSeconds: String(a.duplicates.windowSeconds),
                caps_enabled: a.caps.enabled, caps_action: a.caps.action, caps_threshold: String(a.caps.threshold),
                emoji_enabled: a.emoji.enabled, emoji_action: a.emoji.action, emoji_maxEmoji: String(a.emoji.maxEmoji), emoji_zalgo: a.emoji.zalgo,
                timeoutMinutes: String(a.timeoutMinutes),
                words_list: a.words.list.join("\n"),
                links_allowedDomains: a.links.allowedDomains.join("\n"),
                invites_allowedCodes: a.invites.allowedCodes.join("\n"),
                exempt_roles: a.exemptRoleIds.join(","),
                exempt_channels: a.exemptChannelIds.join(","),
            };
        }
        case "welcome":
            return {
                welcomeEnabled: s.guild.welcomeEnabled,
                welcomeChannelId: s.guild.welcomeChannelId ?? "",
                welcomeMessage: s.guild.welcomeMessage,
                welcomeRoleId: s.guild.welcomeRoleId ?? "",
                we_on: Boolean(s.guild.welcomeEmbed),
                ...(0, embedBuilder_1.embedValues)(s.guild.welcomeEmbed, "we_"),
            };
        case "goodbye":
            return {
                goodbyeEnabled: s.guild.goodbyeEnabled === true,
                goodbyeChannelId: s.guild.goodbyeChannelId ?? "",
                goodbyeMessage: s.guild.goodbyeMessage ?? "",
                ge_on: Boolean(s.guild.goodbyeEmbed),
                ...(0, embedBuilder_1.embedValues)(s.guild.goodbyeEmbed, "ge_"),
            };
        case "tickets":
            return {
                logChannelId: s.tickets.logChannelId ?? "",
                autoCloseHours: String(s.tickets.autoCloseHours),
                transcriptLogging: s.tickets.transcriptLogging,
            };
        case "verification":
            return s.verification
                ? {
                    enabled: s.verification.enabled,
                    verifiedRoleId: s.verification.verifiedRoleId,
                    type: s.verification.type,
                    kickUnverifiedMinutes: String(s.verification.kickUnverifiedMinutes),
                    channelId: s.verification.channelId ?? "",
                }
                : {};
        case "starboard":
            return {
                enabled: s.starboard.enabled,
                channelId: s.starboard.channelId ?? "",
                threshold: String(s.starboard.threshold),
                selfStar: s.starboard.selfStar,
                emoji: s.starboard.emoji,
                ignoredChannels: (s.starboard.ignoredChannels ?? []).join(","),
                ignoredRoles: (s.starboard.ignoredRoles ?? []).join(","),
                mediaSafetyEnabled: (0, mediaSafety_1.normalizeMediaSafety)(s.guild.mediaSafety).enabled,
                mediaSafetyMode: (0, mediaSafety_1.normalizeMediaSafety)(s.guild.mediaSafety).mode,
            };
    }
}
/** Checkbox groups: posted once per ticked item, kept as comma-joined IDs in form values. */
exports.MULTI_FIELDS = {
    automod: ["exempt_roles", "exempt_channels"],
    starboard: ["ignoredChannels", "ignoredRoles"],
};
const MULTI_KEYS = new Set(Object.values(exports.MULTI_FIELDS).flat());
/** Turn a submitted body back into form values, so a rejected form keeps what was typed. */
function submittedValues(body) {
    const v = {};
    for (const [key, raw] of Object.entries(body ?? {})) {
        if (key === "_csrf")
            continue;
        if (MULTI_KEYS.has(key)) {
            v[key] = (Array.isArray(raw) ? raw : [raw]).filter((x) => typeof x === "string").join(",");
            continue;
        }
        const value = Array.isArray(raw) ? raw[raw.length - 1] : raw;
        if (typeof value !== "string")
            continue;
        v[key] = value === "on" ? true : value;
    }
    return v;
}
/** Selects with more options than this get a filter box (dashboard.js); multi lists get a search box. */
exports.SEARCHABLE_OPTIONS = 10;
class Form {
    state;
    px;
    required = new Set();
    constructor(state, px = "") {
        this.state = state;
        this.px = px;
    }
    /**
     * Mark fields as required: they render `required aria-required="true"`
     * and dashboard.js checks them before submit. The server still validates.
     */
    require(...keys) {
        for (const k of keys)
            this.required.add(k);
        return this;
    }
    req(key) {
        return this.required.has(key) ? ' required aria-required="true"' : "";
    }
    str(key) {
        const v = this.state.values[key];
        return typeof v === "string" ? v : "";
    }
    on(key) {
        return this.state.values[key] === true;
    }
    errAttrs(key, helpId) {
        const err = this.state.errors[key];
        const ids = [err ? `${this.px}${key}-error` : "", helpId ?? ""].filter(Boolean).join(" ");
        return `${err ? ' aria-invalid="true"' : ""}${ids ? ` aria-describedby="${ids}"` : ""}${this.req(key)}`;
    }
    errText(key) {
        const err = this.state.errors[key];
        return err ? `<span class="field-error" id="${this.px}${key}-error">${(0, pages_1.escapeHtml)(err)}</span>` : "";
    }
    help(key, text) {
        return text ? `<span class="field-help" id="${this.px}${key}-help">${text}</span>` : "";
    }
    checkbox(key, label, help) {
        return `<div class="field"><label class="check" for="f-${this.px}${key}">
      <input type="checkbox" id="f-${this.px}${key}" name="${key}"${this.on(key) ? " checked" : ""}${this.errAttrs(key)}>
      <span>${(0, pages_1.escapeHtml)(label)}${help ? `<small>${help}</small>` : ""}</span>
    </label>${this.errText(key)}</div>`;
    }
    number(key, label, min, max, help, extra = "") {
        return `<div class="field">
      <label for="f-${this.px}${key}">${(0, pages_1.escapeHtml)(label)}</label>
      <input type="number" id="f-${this.px}${key}" name="${key}" min="${min}" max="${max}" step="1" inputmode="numeric" value="${(0, pages_1.escapeHtml)(this.str(key))}"${this.errAttrs(key, help ? `${this.px}${key}-help` : undefined)}${extra}>
      ${this.errText(key)}${this.help(key, help)}
    </div>`;
    }
    select(key, label, options, help, extra = "") {
        const current = this.str(key);
        let html = "";
        let openGroup;
        for (const o of options) {
            if (o.group !== undefined && o.group !== openGroup) {
                if (openGroup)
                    html += "</optgroup>";
                if (o.group)
                    html += `<optgroup label="${(0, pages_1.escapeHtml)(o.group)}">`;
                openGroup = o.group;
            }
            // A disabled option is never submitted, so the saved choice stays enabled:
            // otherwise saving the form would silently clear it (or fail as blank).
            // Validation still decides whether it may be kept.
            html += `<option value="${(0, pages_1.escapeHtml)(o.value)}"${o.value === current ? " selected" : ""}${o.disabled && o.value !== current ? " disabled" : ""}>${(0, pages_1.escapeHtml)(o.label)}</option>`;
        }
        if (openGroup)
            html += "</optgroup>";
        return `<div class="field">
      <label for="f-${this.px}${key}">${(0, pages_1.escapeHtml)(label)}</label>
      <select id="f-${this.px}${key}" name="${key}"${this.errAttrs(key, help ? `${this.px}${key}-help` : undefined)}${extra}${options.length > exports.SEARCHABLE_OPTIONS ? " data-searchable" : ""}>${html}</select>
      ${this.errText(key)}${this.help(key, help)}
    </div>`;
    }
    text(key, label, max, help, extra = "") {
        return `<div class="field">
      <label for="f-${this.px}${key}">${(0, pages_1.escapeHtml)(label)}</label>
      <input type="text" id="f-${this.px}${key}" name="${key}" maxlength="${max}" autocomplete="off" value="${(0, pages_1.escapeHtml)(this.str(key))}"${this.errAttrs(key, help ? `${this.px}${key}-help` : undefined)}${extra}>
      ${this.errText(key)}${this.help(key, help)}
    </div>`;
    }
    /**
     * A group of checkboxes posting `key` once per ticked item. Saved IDs that
     * are not among the options are listed too (still ticked), so saving the
     * form never drops them silently.
     */
    multi(key, legend, options, help) {
        const picked = new Set(this.str(key).split(",").filter(Boolean));
        const all = options.slice();
        for (const id of picked)
            if (!all.some(o => o.value === id))
                all.push({ value: id, label: `Unknown (${id})`, group: "Not visible to Aegis" });
        let html = "";
        let openGroup;
        all.forEach((o, i) => {
            const group = o.group ?? null;
            if (group !== openGroup) {
                if (openGroup)
                    html += "</div>";
                if (group)
                    html += `<div class="pick-group"><p class="pick-group-title">${(0, pages_1.escapeHtml)(group)}</p>`;
                openGroup = group;
            }
            html += `<label class="check pick" for="f-${this.px}${key}-${i}"><input type="checkbox" id="f-${this.px}${key}-${i}" name="${key}" value="${(0, pages_1.escapeHtml)(o.value)}"${picked.has(o.value) ? " checked" : ""}><span>${(0, pages_1.escapeHtml)(o.label)}</span></label>`;
        });
        if (openGroup)
            html += "</div>";
        const err = this.state.errors[key];
        return `<fieldset class="pick-list" data-pick-list id="f-${this.px}${key}"${err ? ' aria-invalid="true"' : ""}${err || help ? ` aria-describedby="${[err ? `${this.px}${key}-error` : "", help ? `${this.px}${key}-help` : ""].filter(Boolean).join(" ")}"` : ""}>
      <legend>${(0, pages_1.escapeHtml)(legend)} <span class="faint">(${picked.size} picked)</span></legend>
      ${all.length ? `${pickTools(`${this.px}${key}`, legend, all.length)}<div class="pick-scroll">${html}</div>` : `<p class="muted">Nothing to pick from.</p>`}
      ${this.errText(key)}${this.help(key, help)}
    </fieldset>`;
    }
    textarea(key, label, max, help, extra = "") {
        return `<div class="field">
      <label for="f-${this.px}${key}">${(0, pages_1.escapeHtml)(label)}</label>
      <textarea id="f-${this.px}${key}" name="${key}" maxlength="${max}"${this.errAttrs(key, help ? `${this.px}${key}-help` : undefined)}${extra}${extra.includes("data-count-max") ? "" : ` data-count-max="${max}"`}>${(0, pages_1.escapeHtml)(this.str(key))}</textarea>
      ${this.errText(key)}${this.help(key, help)}
    </div>`;
    }
}
exports.Form = Form;
/**
 * The toolbar above a checkbox list: picked items as removable chips, a
 * search box for long lists, and Select all / Select none (acting on the
 * items the search shows). Hidden until dashboard.js wires it up, so the
 * plain checkboxes are all a browser without JavaScript sees.
 */
function pickTools(id, legend, count) {
    if (count < 2)
        return "";
    const search = count > exports.SEARCHABLE_OPTIONS
        ? `<label class="visually-hidden" for="pick-q-${(0, pages_1.escapeHtml)(id)}">Filter ${(0, pages_1.escapeHtml)(legend.toLowerCase())}</label><input class="pick-search" type="search" id="pick-q-${(0, pages_1.escapeHtml)(id)}" placeholder="Filter…" autocomplete="off" data-pick-search>`
        : "";
    return `<ul class="pick-chips" data-pick-chips aria-label="Picked ${(0, pages_1.escapeHtml)(legend.toLowerCase())}" hidden></ul>
      <div class="pick-tools" data-pick-tools hidden>${search}<button class="btn ghost sm" type="button" data-pick-all>Select all</button><button class="btn ghost sm" type="button" data-pick-none>Select none</button></div>`;
}
function channelOptions(channels, noneLabel) {
    return [{ value: "", label: noneLabel, group: null }].concat(channels.map(c => ({ value: c.id, label: `#${c.name}`, group: c.parent ?? "No category" })));
}
/**
 * Options for a picker of roles the dashboard hands out (verified role, join
 * role). A role is pickable only when Aegis can assign it and it is below the
 * viewer's own highest role; the rest are listed greyed out with the reason.
 */
function roleOptions(roles, noneLabel) {
    const opts = noneLabel ? [{ value: "", label: noneLabel }] : [{ value: "", label: "Pick a role" }];
    for (const r of roles) {
        const reason = !r.assignable ? "Aegis cannot assign" : r.aboveViewer ? "above your highest role" : null;
        opts.push({ value: r.id, label: reason ? `@${r.name} (${reason})` : `@${r.name}`, disabled: reason !== null });
    }
    return opts;
}
/** Help text for an assignable-role picker. */
exports.ROLE_PICKER_HELP = "Only roles below both Aegis's highest role and your own can be picked; the others are greyed out with the reason. The server owner can pick any role Aegis can assign.";
/**
 * Explains an assignable-role picker with nothing to pick, saying which limit
 * emptied it: Aegis's role position or Manage Roles, or the viewer's own
 * highest role. Empty string when at least one role is pickable.
 */
function rolePickerEmptyNote(roles) {
    if (roles.some(r => r.assignable && !r.aboveViewer))
        return "";
    if (roles.length === 0) {
        return `<p class="callout warn" data-role-picker-empty>This server has no roles besides @everyone. Create a role in Discord first, then reload this page.</p>`;
    }
    const botBlocked = roles.every(r => !r.assignable);
    const message = botBlocked
        ? "Aegis can't assign any role here. Give Aegis the <strong>Manage Roles</strong> permission and move its role above the roles it should hand out, then reload this page."
        : "Every role Aegis can assign is equal to or above your highest role, so there is nothing you can pick. Ask someone with a higher role (or the server owner) to set this, or have them move your role up.";
    return `<p class="callout warn" data-role-picker-empty>${message}</p>`;
}
function channelPicks(channels, hidden = new Set(), saved = "") {
    const opts = channels.map(c => ({ value: c.id, label: `#${c.name}`, group: c.parent ?? "No category" }));
    // Saved channels Discord now hides from Aegis stay ticked, with the fix spelled out.
    for (const id of saved.split(",").filter(Boolean)) {
        if (hidden.has(id) && !opts.some(o => o.value === id)) {
            opts.push({ value: id, label: `Hidden channel (${id}): give Aegis View Channel`, group: "Aegis can't see these channels" });
        }
    }
    return opts;
}
function rolePicks(roles) {
    return roles.map(r => ({ value: r.id, label: `@${r.name}`, group: null }));
}
/**
 * Explains channel pickers with nothing in them: either every channel is
 * hidden from Aegis (no View Channel) or the server has no text channels.
 * Empty string when there is at least one channel to pick.
 */
function channelPickerEmptyNote(channels, hidden = new Set()) {
    if (channels.length)
        return "";
    const message = hidden.size
        ? `Aegis can't see any text channels here: ${hidden.size === 1 ? "1 channel is" : `${hidden.size} channels are`} hidden from it, so the channel lists are empty. Give Aegis the <strong>View Channel</strong> permission in the channels it should use, then reload this page.`
        : "This server has no text or announcement channels Aegis can use, so the channel lists are empty. Create one (or give Aegis access to one) in Discord, then reload this page.";
    return `<p class="callout warn" data-channel-picker-empty>${message}</p>`;
}
/** Shown where a saved channel is one Discord now hides from Aegis (obfuscated). */
function hiddenChannelNote(id, what) {
    return `<p class="callout warn" data-hidden-channel>Aegis can't see the saved ${what} (<code class="inline">${(0, pages_1.escapeHtml)(id)}</code>). Give Aegis the <strong>View Channel</strong> permission there, or pick a new one.</p>`;
}
function missingNote(id, list, what, hidden = new Set()) {
    if (!id || list.some(x => x.id === id))
        return "";
    if (hidden.has(id))
        return hiddenChannelNote(id, what);
    return `<p class="callout warn">The saved ${what} (<code class="inline">${(0, pages_1.escapeHtml)(id)}</code>) no longer exists or Aegis cannot see it. Pick a new one.</p>`;
}
exports.ACTION_OPTIONS = validation_1.AUTOMOD_ACTIONS.map(a => ({ value: a, label: a === "delete" ? "Delete the message" : a === "warn" ? "Delete and warn" : "Delete and time out" }));
