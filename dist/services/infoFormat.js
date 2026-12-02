"use strict";
/** Pure text helpers for /serverinfo and /userinfo (tested without Discord). */
Object.defineProperty(exports, "__esModule", { value: true });
exports.EXPLICIT_FILTER_LEVELS = exports.VERIFICATION_LEVELS = void 0;
exports.serverSecurityText = serverSecurityText;
exports.fitNames = fitNames;
exports.timeoutLine = timeoutLine;
exports.dateAndAgo = dateAndAgo;
exports.VERIFICATION_LEVELS = {
    0: "None (Unrestricted)",
    1: "Low (Verified Email)",
    2: "Medium (Registered > 5m)",
    3: "High (Member > 10m)",
    4: "Highest (Verified Phone)",
};
exports.EXPLICIT_FILTER_LEVELS = {
    0: "Disabled",
    1: "Members Without Roles",
    2: "All Members",
};
const NOTIFICATION_LEVELS = { 0: "All messages", 1: "Only @mentions" };
const MFA_LEVELS = { 0: "Not required for moderators", 1: "Required for moderators (2FA)" };
/** The Security button's text, with labels instead of Discord's raw numbers. */
function serverSecurityText(g) {
    return [
        `🔒 **Security & Safety Overview for ${g.name}:**`,
        `- Verification level: **${exports.VERIFICATION_LEVELS[g.verificationLevel] ?? `Level ${g.verificationLevel}`}**`,
        `- Explicit content filter: **${exports.EXPLICIT_FILTER_LEVELS[g.explicitContentFilter] ?? `Level ${g.explicitContentFilter}`}**`,
        `- Default notifications: **${NOTIFICATION_LEVELS[g.defaultMessageNotifications] ?? `Level ${g.defaultMessageNotifications}`}**`,
        `- Moderation 2FA: **${MFA_LEVELS[g.mfaLevel] ?? `Level ${g.mfaLevel}`}**`,
    ].join("\n");
}
/**
 * Join names into one line that fits `max` characters, ending with
 * "+N more" when some had to be left out. Names are stripped of characters
 * that would break markdown or look like mentions.
 */
function fitNames(names, max) {
    const clean = names.map(n => n.replace(/[*_`~|>\\]/g, "").replace(/@/g, "@\u200b").trim() || "(unnamed)");
    const out = [];
    let used = 0;
    for (let i = 0; i < clean.length; i++) {
        const rest = clean.length - i;
        const suffix = rest > 1 ? ` +${rest - 1} more` : "";
        const add = (out.length ? 2 : 0) + clean[i].length;
        if (used + add + suffix.length > max) {
            return out.length ? `${out.join(", ")} +${rest} more` : `+${rest} more`;
        }
        out.push(clean[i]);
        used += add;
    }
    return out.join(", ") || "None";
}
/** "⏳ Timed out, ends <t:…:R>" while a timeout is running, else null. */
function timeoutLine(until, now = Date.now()) {
    if (!until || until <= now)
        return null;
    return `Timed out, ends <t:${Math.ceil(until / 1000)}:R>`;
}
/** Discord date plus relative time, e.g. "<t:…:D> (<t:…:R>)". */
function dateAndAgo(ms) {
    const s = Math.floor(ms / 1000);
    return `<t:${s}:D> (<t:${s}:R>)`;
}
