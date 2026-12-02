"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.banChoice = banChoice;
exports.forgetBanList = forgetBanList;
exports.respondBannedUsers = respondBannedUsers;
/**
 * Autocomplete for `/unban user_id`: the server's banned users, searchable by
 * name, ID or ban reason, so moderators no longer need Developer Mode to copy
 * an ID. The ban list is cached for 30 seconds per guild so typing does not
 * hit Discord on every keystroke.
 */
const discord_js_1 = require("discord.js");
const autocomplete_1 = require("../../../utils/autocomplete");
const ttlCache_1 = require("../../../utils/ttlCache");
const prompt_1 = require("./prompt");
/** One choice: "name (id) · reason", with the ID as the value. Pure. */
function banChoice(ban) {
    const reason = (0, prompt_1.stripTempBanMarker)(ban.reason).replace(/\s+/g, " ").trim();
    const temp = /^\[temp:/i.test(ban.reason ?? "");
    const display = ban.user.globalName && ban.user.globalName !== ban.user.username
        ? `${ban.user.globalName} (@${ban.user.username})`
        : `@${ban.user.username}`;
    return {
        name: `${display} · ${ban.user.id}${temp ? " · temp" : ""}${reason ? ` · ${reason.slice(0, 40)}` : ""}`,
        value: ban.user.id,
        keywords: `${ban.user.username} ${ban.user.globalName ?? ""} ${reason}`,
    };
}
const banCache = new ttlCache_1.TtlCache(30_000, 500);
async function loadBans(guild) {
    // One page of 1,000 is plenty for picking by name; an ID can always be pasted.
    const bans = await guild.bans.fetch({ limit: 1000, cache: false }).catch(() => null);
    if (!bans)
        return [];
    return [...bans.values()].map(b => banChoice({ user: b.user, reason: b.reason }));
}
/** Forget a guild's cached ban list (after an unban, so it drops out of the list). */
function forgetBanList(guildId) {
    banCache.delete(guildId);
}
async function respondBannedUsers(interaction) {
    // Autocomplete skips the executor's permission check: ban reasons are staff-only.
    if (!interaction.guild || !interaction.memberPermissions?.has(discord_js_1.PermissionFlagsBits.BanMembers)) {
        await interaction.respond([]);
        return;
    }
    const guild = interaction.guild;
    const items = await banCache.getOrLoad(guild.id, () => loadBans(guild)).catch(() => []);
    const typed = String(interaction.options.getFocused() ?? "").replace(/[<@!>]/g, "");
    await interaction.respond((0, autocomplete_1.rankChoices)(items, typed));
}
