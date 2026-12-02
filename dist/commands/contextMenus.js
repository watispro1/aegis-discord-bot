"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.contextMenus = void 0;
exports.reportLogEmbed = reportLogEmbed;
exports.reportLinks = reportLinks;
exports.reportBlock = reportBlock;
exports.reportReply = reportReply;
exports.dispatchContextMenu = dispatchContextMenu;
exports.contextMenuRegistrationData = contextMenuRegistrationData;
/**
 * Right-click (Apps menu) commands: User Info and Avatar on a member,
 * Report Message and Remind Me About This on a message. They run through executeContextMenu, so they get
 * the same guild-only, permission, cooldown and error-ID handling as slash commands.
 */
const discord_js_1 = require("discord.js");
const executor_1 = require("./executor");
const logger_1 = require("../utils/logger");
const userinfo_1 = require("./general/userinfo");
const avatar_1 = require("./general/avatar");
const logging_1 = require("../services/logging");
const safeText_1 = require("../utils/safeText");
const message_1 = require("./general/remindme/message");
const links_1 = require("../config/links");
const userInfo = {
    data: new discord_js_1.ContextMenuCommandBuilder().setName("User Info").setType(discord_js_1.ApplicationCommandType.User),
    description: "Right-click a member → Apps → User Info: their profile (mods also see cases and trust).",
    guildOnly: true,
    execute: (interaction) => (0, userinfo_1.showUserInfo)(interaction, interaction.targetUser),
};
const avatar = {
    data: new discord_js_1.ContextMenuCommandBuilder().setName("Avatar").setType(discord_js_1.ApplicationCommandType.User),
    description: "Right-click a member → Apps → Avatar: avatar, server avatar and banner.",
    guildOnly: true,
    execute: (interaction) => (0, avatar_1.showAvatar)(interaction, interaction.targetUser, "main", true),
};
/** The log entry for a reported message. Pure, so it can be tested without Discord. */
function reportLogEmbed(message, reporter) {
    const content = message.content?.trim() ? (0, safeText_1.truncate)(message.content, 1000) : "*(no text content)*";
    return {
        title: "🚩 Message reported",
        color: 0xf59e0b,
        description: `${content}\n\n[Jump to message](${message.url})`,
        fields: [
            { name: "Author", value: `<@${message.author.id}> (${message.author.tag} · \`${message.author.id}\`)`, inline: true },
            { name: "Reported by", value: `<@${reporter.id}> (${reporter.tag})`, inline: true },
            { name: "Channel", value: `<#${message.channelId}>`, inline: true },
            { name: "Sent", value: `<t:${Math.floor(message.createdTimestamp / 1000)}:R>`, inline: true },
            ...(message.attachments.size ? [{ name: "Attachments", value: String(message.attachments.size), inline: true }] : []),
        ],
        footer: { text: `Message ID ${message.id}` },
    };
}
/** Link buttons on the report: the message itself and the author's dashboard page. Pure. */
function reportLinks(guildId, message) {
    return new discord_js_1.ActionRowBuilder().addComponents(new discord_js_1.ButtonBuilder().setStyle(discord_js_1.ButtonStyle.Link).setLabel("Jump to message").setURL(message.url), new discord_js_1.ButtonBuilder().setStyle(discord_js_1.ButtonStyle.Link).setLabel("Author on dashboard").setURL((0, links_1.memberPageUrl)(guildId, message.author.id)));
}
/** Why a message can't be reported, or null. Aegis's own and Discord system messages aren't member content. Pure. */
function reportBlock(message, reporterId, botId) {
    if (message.author.id === reporterId)
        return "own";
    if (botId && message.author.id === botId)
        return "bot-self";
    if (message.system)
        return "system";
    return null;
}
/** What the reporter is told, privately. */
function reportReply(outcome) {
    if (outcome === "own")
        return "❌ You can't report your own message.";
    if (outcome === "bot-self")
        return "❌ That's an Aegis message. If something's wrong with it, tell a moderator directly.";
    if (outcome === "system")
        return "❌ Discord system messages (joins, boosts, pins) can't be reported.";
    if (outcome === "sent")
        return "✅ Thanks — the message was reported to this server's moderators. The author isn't told who reported it.";
    return "⚠️ This server has no log channel set up (or logging is off or unreachable), so the report couldn't be delivered. Please contact a moderator directly. (Admins: check `/logging status` or `/diagnostics`.)";
}
const reportMessage = {
    data: new discord_js_1.ContextMenuCommandBuilder().setName("Report Message").setType(discord_js_1.ApplicationCommandType.Message),
    description: "Right-click a message → Apps → Report Message: privately flags it to the moderators' log.",
    guildOnly: true,
    cooldownMs: 30_000,
    async execute(raw) {
        const interaction = raw;
        const message = interaction.targetMessage;
        const blocked = reportBlock(message, interaction.user.id, interaction.client.user?.id);
        if (blocked) {
            await interaction.reply({ content: reportReply(blocked), flags: discord_js_1.MessageFlags.Ephemeral });
            return;
        }
        await interaction.deferReply({ flags: discord_js_1.MessageFlags.Ephemeral });
        const sent = await (0, logging_1.sendGuildLog)(interaction.client, interaction.guildId, reportLogEmbed(message, interaction.user), undefined, [reportLinks(interaction.guildId, message)]);
        await interaction.editReply({ content: reportReply(sent ? "sent" : "no-log") });
    },
};
const remindMe = {
    data: new discord_js_1.ContextMenuCommandBuilder().setName("Remind Me About This").setType(discord_js_1.ApplicationCommandType.Message),
    description: "Right-click a message → Apps → Remind Me About This: pick when, and Aegis DMs you a link back to it.",
    guildOnly: true,
    cooldownMs: 5_000,
    execute: (interaction) => (0, message_1.remindAboutMessage)(interaction),
};
exports.contextMenus = new Map([userInfo, avatar, reportMessage, remindMe].map((menu) => [menu.data.name, menu]));
/** Runs the context menu the interaction names (from client.ts's interactionCreate). */
async function dispatchContextMenu(interaction) {
    const menu = exports.contextMenus.get(interaction.commandName);
    if (menu)
        await (0, executor_1.executeContextMenu)(menu, interaction);
    else
        logger_1.logger.warn(`Unknown context menu: ${interaction.commandName}`);
}
/** Registration payloads for the context menus (server-only). */
function contextMenuRegistrationData() {
    return Array.from(exports.contextMenus.values(), (menu) => {
        const data = menu.data.toJSON();
        if (menu.guildOnly) {
            data.contexts ??= [discord_js_1.InteractionContextType.Guild];
            data.dm_permission = false;
        }
        return data;
    });
}
