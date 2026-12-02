"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.STAR_EMOJI_PRESETS = void 0;
exports.applyIgnoreChange = applyIgnoreChange;
exports.ignoreChangeMessage = ignoreChangeMessage;
exports.clippedMentions = clippedMentions;
exports.starEmojiChoices = starEmojiChoices;
exports.starboardListLine = starboardListLine;
exports.ignoreRoleProblem = ignoreRoleProblem;
/**
 * /starboard settings helpers: the ignore-list change (and what to say about
 * it), emoji suggestions, list lines with jump links, and mention lists that
 * fit an embed field. Pure apart from the types.
 */
const inputChecks_1 = require("./inputChecks");
/** Apply an add/remove to the ignore lists, saying what changed and what already was. Pure. */
function applyIgnoreChange(current, action, target) {
    const out = { ignoredChannels: [...current.ignoredChannels], ignoredRoles: [...current.ignoredRoles], changed: [], unchanged: [] };
    const apply = (list, id, mention) => {
        const has = list.includes(id);
        if (action === "add" ? has : !has) {
            out.unchanged.push(mention);
            return list;
        }
        out.changed.push(mention);
        return action === "add" ? [...list, id] : list.filter(x => x !== id);
    };
    if (target.channelId)
        out.ignoredChannels = apply(out.ignoredChannels, target.channelId, `<#${target.channelId}>`);
    if (target.roleId)
        out.ignoredRoles = apply(out.ignoredRoles, target.roleId, `<@&${target.roleId}>`);
    return out;
}
/** The reply after an ignore change. Pure. */
function ignoreChangeMessage(action, c) {
    const parts = [];
    if (c.changed.length)
        parts.push(`⭐ ${action === "add" ? "Added" : "Removed"} ${c.changed.join(" and ")} ${action === "add" ? "to" : "from"} the starboard ignore list.`);
    if (c.unchanged.length)
        parts.push(`ℹ️ ${c.unchanged.join(" and ")} ${c.unchanged.length === 1 ? "was" : "were"} ${action === "add" ? "already ignored" : "not on the ignore list"}.`);
    return parts.join("\n");
}
/** Mentions joined with ", ", ending "and N more" so it fits an embed field. Pure. */
function clippedMentions(mentions, budget = 1000) {
    if (!mentions.length)
        return "None";
    const shown = [];
    let used = 0;
    for (const m of mentions) {
        if (used + m.length + 2 > budget - 20)
            break;
        shown.push(m);
        used += m.length + 2;
    }
    const rest = mentions.length - shown.length;
    return `${shown.join(", ")}${rest ? ` and ${rest} more` : ""}`;
}
/** Emoji offered by /starboard emoji autocomplete before the server's own. */
exports.STAR_EMOJI_PRESETS = ["⭐", "🌟", "✨", "💫", "🔥", "❤️", "👍", "🏆", "💯", "😂"];
/** Emoji autocomplete: what was typed (when valid), the presets, then the server's emojis matching the text. Pure. */
function starEmojiChoices(typed, serverEmojis) {
    const q = typed.trim();
    const out = [];
    if (q && (0, inputChecks_1.checkReactionEmoji)(q).ok)
        out.push({ name: `${q} (as typed)`, value: q });
    const lower = q.toLowerCase().replace(/[:<>]/g, "");
    if (!lower || out.length)
        for (const e of exports.STAR_EMOJI_PRESETS)
            if (e !== q)
                out.push({ name: e, value: e });
    for (const e of serverEmojis) {
        if (!e.name)
            continue;
        if (lower && !e.name.toLowerCase().includes(lower))
            continue;
        out.push({ name: `:${e.name}: (server emoji)`, value: `<${e.animated ? "a" : ""}:${e.name}:${e.id}>` });
    }
    return out.slice(0, 25);
}
/** One line of /starboard list, with links to the original and the starboard post. Pure. */
function starboardListLine(e, index, guildId, emoji) {
    const ts = Math.floor(new Date(e.createdAt).getTime() / 1000);
    const source = `[original](https://discord.com/channels/${guildId}/${e.sourceChannelId}/${e.sourceMessageId})`;
    const board = e.starboardChannelId && e.starboardMessageId ? ` · [starboard post](https://discord.com/channels/${guildId}/${e.starboardChannelId}/${e.starboardMessageId})` : "";
    return `**${index + 1}.** ${e.starCount} ${emoji} · <#${e.sourceChannelId}>${e.authorId ? ` · <@${e.authorId}>` : ""} · <t:${ts}:R>\n${source}${board}`;
}
/** Ignoring @everyone would keep every message off the starboard; removing it from the list is always fine. */
function ignoreRoleProblem(guildId, roleId, action) {
    if (action !== "add" || roleId !== guildId)
        return null;
    return "❌ Ignoring @everyone would keep every message off the starboard. Pick a specific role, or turn the starboard off with `/starboard toggle`.";
}
