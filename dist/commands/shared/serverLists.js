"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.channelTreeLines = channelTreeLines;
exports.stickerLine = stickerLine;
/**
 * Lists behind the /serverinfo detail buttons: the channel tree (categories
 * with their channels, in Discord's order) and the sticker list. Pure.
 */
const discord_js_1 = require("discord.js");
const THREAD_TYPES = new Set([discord_js_1.ChannelType.PublicThread, discord_js_1.ChannelType.PrivateThread, discord_js_1.ChannelType.AnnouncementThread]);
const VOICE_TYPES = new Set([discord_js_1.ChannelType.GuildVoice, discord_js_1.ChannelType.GuildStageVoice]);
function icon(type) {
    if (VOICE_TYPES.has(type))
        return "🔊";
    if (type === discord_js_1.ChannelType.GuildAnnouncement)
        return "📢";
    if (type === discord_js_1.ChannelType.GuildForum || type === discord_js_1.ChannelType.GuildMedia)
        return "🗂️";
    return "#️⃣";
}
/** Text channels before voice inside a category, then by position, as Discord shows them. */
function order(a, b) {
    const va = VOICE_TYPES.has(a.type) ? 1 : 0;
    const vb = VOICE_TYPES.has(b.type) ? 1 : 0;
    return va - vb || a.position - b.position || a.name.localeCompare(b.name);
}
/**
 * One line per channel, grouped under its category (channels with no
 * category first). Threads are left out; the embed already counts them.
 */
function channelTreeLines(channels) {
    const list = channels.filter(c => !THREAD_TYPES.has(c.type));
    const categories = list.filter(c => c.type === discord_js_1.ChannelType.GuildCategory).sort((a, b) => a.position - b.position);
    const categoryIds = new Set(categories.map(c => c.id));
    const lines = [];
    const childrenOf = (id) => list
        .filter(c => c.type !== discord_js_1.ChannelType.GuildCategory && (id === null ? !c.parentId || !categoryIds.has(c.parentId) : c.parentId === id))
        .sort(order);
    for (const c of childrenOf(null))
        lines.push(`${icon(c.type)} <#${c.id}>`);
    for (const cat of categories) {
        const kids = childrenOf(cat.id);
        lines.push(`📁 **${cat.name.slice(0, 90)}** (${kids.length})`);
        for (const c of kids)
            lines.push(`\u2003${icon(c.type)} <#${c.id}>`);
    }
    return lines;
}
/** A sticker line: name, its emoji tag and description when set. */
function stickerLine(s) {
    const tag = s.tags ? ` · :${s.tags.replace(/:/g, "").slice(0, 32)}:` : "";
    const desc = s.description ? `\n-# ${s.description.replace(/\s+/g, " ").slice(0, 100)}` : "";
    return `🏷️ **${s.name.slice(0, 60)}**${tag}${desc}`;
}
