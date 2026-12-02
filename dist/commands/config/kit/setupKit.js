"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.onOff = exports.POST_FILE_PERMISSIONS = exports.POST_EMBED_PERMISSIONS = void 0;
exports.dashboardPageUrl = dashboardPageUrl;
exports.dashboardButton = dashboardButton;
exports.dashboardRow = dashboardRow;
exports.missingFrom = missingFrom;
exports.channelPermissionMessage = channelPermissionMessage;
exports.botMember = botMember;
exports.botChannelProblem = botChannelProblem;
exports.botRoleProblem = botRoleProblem;
exports.botHas = botHas;
exports.replyError = replyError;
/**
 * Shared helpers for the server-setup commands (/automod, /logging, /ticket,
 * /verify, /welcome, /rolepanel, /config…): dashboard deep links, up-front
 * checks that Aegis can post in a channel or hand out a role, and private
 * error replies that work whether or not the interaction was deferred.
 *
 * The checks are deliberately tolerant: when Aegis can't tell (its own member
 * isn't cached, a channel object has no permission data) they return null and
 * let the action itself report a failure, rather than refusing a valid setup.
 */
const discord_js_1 = require("discord.js");
const links_1 = require("../../../config/links");
const channels_1 = require("../../../utils/channels");
/** Absolute link to one page of this server's dashboard. */
function dashboardPageUrl(guildId, page = "") {
    const base = (0, links_1.dashboardUrl)(guildId);
    return page ? `${base}/${page}` : base;
}
/** A link button to a dashboard page. */
function dashboardButton(guildId, page, label = "Open on dashboard") {
    return new discord_js_1.ButtonBuilder().setStyle(discord_js_1.ButtonStyle.Link).setLabel(label.slice(0, 80)).setEmoji("🧭").setURL(dashboardPageUrl(guildId, page));
}
/** One row holding a single dashboard link button. */
function dashboardRow(guildId, page, label) {
    return new discord_js_1.ActionRowBuilder().addComponents(dashboardButton(guildId, page, label));
}
/** What Aegis needs to post embeds in a channel. */
exports.POST_EMBED_PERMISSIONS = [
    [discord_js_1.PermissionFlagsBits.ViewChannel, "View Channel"],
    [discord_js_1.PermissionFlagsBits.SendMessages, "Send Messages"],
    [discord_js_1.PermissionFlagsBits.EmbedLinks, "Embed Links"],
];
/** Posting plus file uploads (ticket transcripts). */
exports.POST_FILE_PERMISSIONS = [...exports.POST_EMBED_PERMISSIONS, [discord_js_1.PermissionFlagsBits.AttachFiles, "Attach Files"]];
/** Names of the permissions in `check` that `perms` lacks. Pure. */
function missingFrom(perms, check) {
    if (!perms)
        return [];
    return check.filter(([bit]) => !perms.has(bit)).map(([, name]) => name);
}
/** "❌ Aegis needs **A**, **B** in <#id>…" with where to fix it. Pure. */
function channelPermissionMessage(channelId, missing) {
    return `❌ Aegis needs **${missing.join("**, **")}** in <#${channelId}>. Give Aegis's role those permissions in the channel's settings → Permissions, then try again.`;
}
/** Aegis's own member, cached or fetched; null when it can't be read. */
async function botMember(guild) {
    if (guild.members.me)
        return guild.members.me;
    const fetched = await guild.members.fetchMe?.().catch(() => null);
    return fetched ?? null;
}
/**
 * Why Aegis can't use a channel (hidden from it, or missing permissions), or
 * null when it can or when that can't be determined.
 */
async function botChannelProblem(guild, channel, check = exports.POST_EMBED_PERMISSIONS) {
    const cached = guild.channels?.cache?.get(channel.id);
    if ((0, channels_1.isObfuscatedChannel)(channel) || (0, channels_1.isObfuscatedChannel)(cached))
        return `❌ ${(0, channels_1.hiddenChannelMessage)(channel.id)}`;
    const me = await botMember(guild);
    const target = (cached ?? channel);
    if (!me || typeof target.permissionsFor !== "function")
        return null;
    const missing = missingFrom(target.permissionsFor(me), check);
    return missing.length ? channelPermissionMessage(channel.id, missing) : null;
}
/**
 * Why Aegis can't hand out (or take away) a role, or null when it can or when
 * that can't be determined. `use` finishes the sentence, e.g. "as the verified role".
 */
function botRoleProblem(guild, role, use = "here") {
    if (role.id === guild.id)
        return `❌ @everyone can't be used ${use}. Pick a real role.`;
    if (role.managed === true)
        return `❌ <@&${role.id}> is managed by an integration (a bot or boost role), so it can't be used ${use}.`;
    const me = guild.members.me;
    if (me?.permissions && !me.permissions.has(discord_js_1.PermissionFlagsBits.ManageRoles)) {
        return "❌ Aegis needs **Manage Roles** to hand out roles. Give Aegis's role that permission in Server Settings → Roles.";
    }
    const top = me?.roles?.highest?.position;
    const aboveBot = role.editable === false || (typeof top === "number" && typeof role.position === "number" && role.position >= top);
    if (aboveBot) {
        return `❌ <@&${role.id}> is at or above Aegis's highest role, so Aegis can't hand it out. Drag the Aegis role above it in Server Settings → Roles, then try again.`;
    }
    return null;
}
/** Whether Aegis holds a server-wide permission; true when it can't be read. */
function botHas(guild, bit) {
    const perms = guild.members.me?.permissions;
    return perms ? perms.has(bit) : true;
}
/** Answer privately with an error, however far the interaction has got. */
async function replyError(interaction, content) {
    const payload = { content, allowedMentions: { parse: [] } };
    if (interaction.deferred && !interaction.replied)
        await interaction.editReply({ ...payload, embeds: [], components: [] }).catch(() => null);
    else if (interaction.replied)
        await interaction.followUp({ ...payload, flags: discord_js_1.MessageFlags.Ephemeral }).catch(() => null);
    else
        await interaction.reply({ ...payload, flags: discord_js_1.MessageFlags.Ephemeral }).catch(() => null);
}
const onOff = (on) => (on ? "✅ On" : "❌ Off");
exports.onOff = onOff;
