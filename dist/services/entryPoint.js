"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.JOIN_SETUP_STEPS = exports.mongoWelcomeStore = exports.DM_STAFF_NOTE = exports.ENTRY_HELP_CATEGORIES = void 0;
exports.buildEntryHelp = buildEntryHelp;
exports.handleGuildEntryHelp = handleGuildEntryHelp;
exports.firstDmFrom = firstDmFrom;
exports.sendDmHelp = sendDmHelp;
exports.memoryWelcomeStore = memoryWelcomeStore;
exports.buildJoinWelcome = buildJoinWelcome;
exports.missingInvitePermissions = missingInvitePermissions;
exports.sendJoinWelcome = sendJoinWelcome;
exports._resetEntryPointForTests = _resetEntryPointForTests;
/**
 * The Discord side of Aegis's entry points: the compact help card shown for a
 * bare @mention, `a!help` / `!help` / `aegis help`, help words or a first
 * message in DMs, and the one-time welcome posted when Aegis joins a server.
 * Rules live in entryPointLogic.ts.
 */
const mongoose_1 = __importDefault(require("mongoose"));
const discord_js_1 = require("discord.js");
const extraModels_1 = require("../database/extraModels");
const modmailModels_1 = require("../database/modmailModels");
const links_1 = require("../config/links");
const embedStyle_1 = require("../utils/embedStyle");
const catalogPermissions_1 = require("../web/catalogPermissions");
const ttlCache_1 = require("../utils/ttlCache");
const logger_1 = require("../utils/logger");
const entryPointLogic_1 = require("./entryPointLogic");
/** Top areas with a few commands each. Kept short: /help has the full, permission-aware list. */
exports.ENTRY_HELP_CATEGORIES = [
    { name: "🔨 Moderation", commands: ["warn", "timeout", "ban", "case"] },
    { name: "🛡️ Safety", commands: ["automod", "incident", "trust"] },
    { name: "🗳️ Community", commands: ["poll", "giveaway", "suggest"] },
    { name: "🎫 Support", commands: ["ticket", "modmail"] },
    { name: "⚙️ Setup", commands: ["dashboard", "config", "diagnostics"] },
];
exports.DM_STAFF_NOTE = "To contact a server's staff, DM me while ModMail is on in that server.";
function linkButtons() {
    return new discord_js_1.ActionRowBuilder().addComponents(new discord_js_1.ButtonBuilder().setLabel("Commands").setStyle(discord_js_1.ButtonStyle.Link).setURL((0, links_1.siteUrl)("/commands")).setEmoji("📋"), new discord_js_1.ButtonBuilder().setLabel("Dashboard").setStyle(discord_js_1.ButtonStyle.Link).setURL((0, links_1.dashboardUrl)()).setEmoji("🖥️"), new discord_js_1.ButtonBuilder().setLabel("Support server").setStyle(discord_js_1.ButtonStyle.Link).setURL((0, links_1.supportServerUrl)()).setEmoji("💬"), new discord_js_1.ButtonBuilder().setLabel("Invite").setStyle(discord_js_1.ButtonStyle.Link).setURL((0, links_1.inviteUrl)()).setEmoji("➕"));
}
/** The compact help card: what Aegis is, where to start, and the main links. */
function buildEntryHelp(o = {}) {
    const embed = new discord_js_1.EmbedBuilder()
        .setColor(0x5865f2)
        .setTitle("👋 Hi, I'm Aegis")
        .setDescription("I use slash commands. Start with **/help** to see every command you can use.\n" +
        "Type `/` in the message box and pick Aegis to browse them.")
        .addFields(exports.ENTRY_HELP_CATEGORIES.map(c => ({ name: c.name, value: c.commands.map(n => `\`/${n}\``).join(" "), inline: true })))
        .setFooter((0, embedStyle_1.footer)("New here? Run /dashboard or open the web dashboard to set things up"));
    if (o.dm) {
        const lines = [exports.DM_STAFF_NOTE];
        if (o.hasOpenTicket)
            lines.push("You have a ModMail conversation open: anything else you send here goes to that server's staff.");
        embed.addFields({ name: "📨 Contacting staff", value: lines.join("\n"), inline: false });
    }
    return { embeds: [embed], components: [linkButtons()] };
}
/* Servers: @mention and typed help */
const channelCooldown = new entryPointLogic_1.KeyedCooldown(entryPointLogic_1.ENTRY_HELP_COOLDOWN_MS);
/**
 * Answers a bare @mention or a typed help phrase with the help card.
 * Returns true when the message was a help trigger (answered or skipped), so
 * the caller does not also run autoresponders on it. Fails silently when
 * Aegis can't post an embed in the channel, and answers each channel at most
 * once per 10 seconds.
 */
async function handleGuildEntryHelp(client, message) {
    if (!message.inGuild() || message.author.bot)
        return false;
    const botId = client.user?.id;
    if (!botId)
        return false;
    const me = message.guild.members.me;
    if (!(0, entryPointLogic_1.isGuildHelpTrigger)(message.content, botId, me?.roles.botRole?.id ?? null))
        return false;
    if (!me)
        return true;
    const perms = message.channel.permissionsFor(me)?.bitfield ?? null;
    if (!(0, entryPointLogic_1.canPostHelp)(perms, message.channel.isThread()))
        return true;
    if (!channelCooldown.take(message.channelId))
        return true;
    const payload = { ...buildEntryHelp(), allowedMentions: entryPointLogic_1.ENTRY_MENTIONS };
    if ((0, entryPointLogic_1.canReplyTo)(perms)) {
        await message.reply({ ...payload, failIfNotExists: false }).catch(() => null);
    }
    else {
        await message.channel.send(payload).catch(() => null);
    }
    return true;
}
/* DMs */
const dmSeen = new ttlCache_1.TtlCache(entryPointLogic_1.DM_FIRST_SEEN_MS, 50_000);
/** True the first time a user DMs Aegis in a day; marks them as seen. */
function firstDmFrom(userId) {
    if (dmSeen.get(userId))
        return false;
    dmSeen.set(userId, true);
    return true;
}
/** Replies to a DM with the help card and the ModMail note. Never pings. */
async function sendDmHelp(message, o = {}) {
    dmSeen.set(message.author.id, true);
    await message.reply({ ...buildEntryHelp({ dm: true, hasOpenTicket: o.hasOpenTicket }), allowedMentions: entryPointLogic_1.ENTRY_MENTIONS }).catch(() => null);
}
exports.mongoWelcomeStore = {
    async claim(guildId) {
        // Without a database connection, stay quiet rather than risk repeats.
        if (mongoose_1.default.connection.readyState !== 1)
            return false;
        try {
            await extraModels_1.JoinWelcomeModel.create({ guildId });
            return true;
        }
        catch (err) {
            if ((0, modmailModels_1.isDuplicateKey)(err))
                return false;
            throw err;
        }
    },
    async release(guildId) {
        await extraModels_1.JoinWelcomeModel.deleteOne({ guildId });
    },
};
function memoryWelcomeStore() {
    const claimed = new Set();
    return {
        claimed,
        async claim(id) { if (claimed.has(id))
            return false; claimed.add(id); return true; },
        async release(id) { claimed.delete(id); },
    };
}
/** The three first steps the join welcome suggests, in order. Exported for tests. */
exports.JOIN_SETUP_STEPS = [
    { name: "1. Check permissions", value: "`/diagnostics` lists anything Aegis is missing and exactly where to grant it." },
    { name: "2. Pick a log channel", value: "`/logging channel` so every moderation action is recorded." },
    { name: "3. Turn on protection", value: "`/preset apply` sets sensible automod rules; `/automod discord setup` adds Discord's own AutoMod rules." },
];
/**
 * The one message Aegis posts when it joins a server. `missing` lists
 * permission names Aegis's role lacks (from the invite), shown as a warning
 * so the admin who just added it can fix them first.
 */
function buildJoinWelcome(o = {}) {
    const missing = (o.missing ?? []).slice(0, 12);
    const embed = new discord_js_1.EmbedBuilder()
        .setColor(missing.length ? embedStyle_1.COLORS.warn : embedStyle_1.COLORS.brand)
        .setTitle("🛡️ Thanks for adding Aegis!")
        .setDescription("Run **/help** to get started: it lists every command you can use here.\n" +
        "Admins can set up moderation, automod, logging and more from the dashboard.")
        .addFields(exports.JOIN_SETUP_STEPS.map(f => ({ ...f, inline: false })))
        .setFooter((0, embedStyle_1.footer)("You can also @mention me any time for a quick start"))
        .setTimestamp();
    if (missing.length) {
        embed.addFields({
            name: "⚠️ Missing permissions",
            value: `Aegis's role is missing ${missing.map(n => `**${n}**`).join(", ")}. Give them to the role in Server Settings → Roles, or open the invite again and approve them.`.slice(0, 1024),
        });
    }
    const row = new discord_js_1.ActionRowBuilder().addComponents(new discord_js_1.ButtonBuilder().setLabel("Dashboard").setStyle(discord_js_1.ButtonStyle.Link).setURL((0, links_1.dashboardUrl)()).setEmoji("🖥️"), new discord_js_1.ButtonBuilder().setLabel("Commands").setStyle(discord_js_1.ButtonStyle.Link).setURL((0, links_1.siteUrl)("/commands")).setEmoji("📋"), new discord_js_1.ButtonBuilder().setLabel("Support server").setStyle(discord_js_1.ButtonStyle.Link).setURL((0, links_1.supportServerUrl)()).setEmoji("💬"));
    return { embeds: [embed], components: [row] };
}
/** Invite permissions Aegis's role lacks right after joining, as Discord names them. */
function missingInvitePermissions(me) {
    const have = me.permissions;
    if (!have || typeof have.has !== "function")
        return [];
    const wanted = new discord_js_1.PermissionsBitField((0, catalogPermissions_1.botPermissionBitfield)());
    return wanted.toArray().filter(f => !have.has(discord_js_1.PermissionFlagsBits[f])).map(embedStyle_1.permissionName);
}
function canSendIn(channel, me) {
    if (!channel || channel.type !== discord_js_1.ChannelType.GuildText)
        return false;
    return (0, entryPointLogic_1.canPostHelp)(channel.permissionsFor(me)?.bitfield ?? null, false);
}
/**
 * Posts one short, non-pinging welcome in the system channel (or the highest
 * text channel Aegis can post in). Skips silently without permission, when
 * turned off with `JOIN_WELCOME=off`, or when this server was welcomed in the
 * last 30 days.
 */
async function sendJoinWelcome(guild, store = exports.mongoWelcomeStore) {
    if (!(0, entryPointLogic_1.joinWelcomeEnabled)())
        return "disabled";
    const me = guild.members.me ?? await guild.members.fetchMe().catch(() => null);
    if (!me)
        return "no-channel";
    const system = guild.systemChannel;
    const others = [...guild.channels.cache.values()]
        .filter(c => c.type === discord_js_1.ChannelType.GuildText && c.id !== system?.id)
        .map(c => ({ id: c.id, canSend: canSendIn(c, me), position: "rawPosition" in c ? Number(c.rawPosition) : 0 }));
    const targetId = (0, entryPointLogic_1.pickWelcomeChannel)(system ? { id: system.id, canSend: canSendIn(system, me), position: -1 } : null, others);
    if (!targetId)
        return "no-channel";
    let claimed;
    try {
        claimed = await store.claim(guild.id);
    }
    catch (err) {
        logger_1.logger.warn(`Join welcome: could not record ${guild.id}:`, err);
        return "failed";
    }
    if (!claimed)
        return "already";
    const channel = guild.channels.cache.get(targetId);
    if (!channel?.isTextBased() || !("send" in channel)) {
        await store.release(guild.id).catch(() => null);
        return "failed";
    }
    const sent = await channel.send({ ...buildJoinWelcome({ missing: missingInvitePermissions(me) }), allowedMentions: entryPointLogic_1.ENTRY_MENTIONS }).catch(() => null);
    if (!sent) {
        await store.release(guild.id).catch(() => null);
        return "failed";
    }
    return "sent";
}
function _resetEntryPointForTests() {
    channelCooldown.clear();
    dmSeen.clear();
}
