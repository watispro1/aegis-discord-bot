"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.VARIABLES = exports.WELCOME_MESSAGE_MAX = void 0;
exports.unknownVariables = unknownVariables;
exports.welcomeMessageProblem = welcomeMessageProblem;
exports.buildWelcomeStatus = buildWelcomeStatus;
exports.buildWelcomeButtons = buildWelcomeButtons;
/** Pure builders for /welcome: the status card, its buttons, and message checks. */
const discord_js_1 = require("discord.js");
const templateText_1 = require("../../../services/templateText");
const setupKit_1 = require("../../config/kit/setupKit");
/** Longest welcome message the settings store keeps; anything longer was silently replaced by the default. */
exports.WELCOME_MESSAGE_MAX = 1000;
/** Variables shown to admins ({member_count} still works as an alias of {count}). */
exports.VARIABLES = ["{user}", "{username}", "{server}", "{count}", "{memberOrdinal}"];
const KNOWN = new Set(templateText_1.TEMPLATE_VARIABLES.map(([v]) => v).concat("{member_ordinal}"));
/** `{things}` in a message that Aegis won't fill in (typos like `{users}`), so they'd show up as-is. Pure. */
function unknownVariables(text) {
    const found = text.match(/\{[A-Za-z_]+\}/g) ?? [];
    return [...new Set(found.filter(v => !KNOWN.has(v)))];
}
/** Problems with a new welcome message, or null when it is fine. Pure. */
function welcomeMessageProblem(text) {
    const t = text.trim();
    if (!t)
        return "❌ The welcome message can't be empty.";
    if (t.length > exports.WELCOME_MESSAGE_MAX)
        return `❌ Keep the welcome message to ${exports.WELCOME_MESSAGE_MAX} characters (it's ${t.length}).`;
    return null;
}
function buildWelcomeStatus(cfg, iconUrl) {
    const enabled = cfg.welcomeEnabled ?? false;
    const warning = enabled && !cfg.welcomeChannelId ? "\n⚠️ Welcoming is on but there's no channel, so nothing is sent. Run `/welcome channel`." : "";
    return new discord_js_1.EmbedBuilder()
        .setColor(enabled && cfg.welcomeChannelId ? 0x57F287 : 0xED4245)
        .setTitle("👋 Welcome Message Configuration")
        .setThumbnail(iconUrl)
        .setDescription(`Use the buttons to turn welcoming on or off, or preview the message.${warning}`)
        .addFields({ name: "🟢 Status", value: enabled ? "**Enabled** — messages are sent on join" : "**Disabled** — no messages are sent", inline: false }, { name: "📌 Channel", value: cfg.welcomeChannelId ? `<#${cfg.welcomeChannelId}>` : "❌ Not set — use `/welcome channel`", inline: true }, { name: "🎭 Auto-role", value: cfg.welcomeRoleId ? `<@&${cfg.welcomeRoleId}>` : "None — `/welcome role`", inline: true }, { name: "🖼️ Embed", value: cfg.welcomeEmbed ? "✅ Set on the dashboard" : "None", inline: true }, { name: "📝 Message", value: (cfg.welcomeMessage ? `\`\`\`\n${cfg.welcomeMessage.replace(/`/g, "ˋ").slice(0, 300)}${cfg.welcomeMessage.length > 300 ? "…" : ""}\n\`\`\`` : "⚠️ Using the default message"), inline: false }, { name: "👋 Goodbye", value: cfg.goodbyeEnabled && cfg.goodbyeChannelId ? `On → <#${cfg.goodbyeChannelId}>` : "Off (set it up on the dashboard)", inline: true }, { name: "🔣 Variables", value: exports.VARIABLES.map(v => `\`${v}\``).join("  "), inline: false })
        .setFooter({ text: "Edit the text with /welcome message · test it with /welcome test" })
        .setTimestamp();
}
function buildWelcomeButtons(cfg, guildId) {
    const enabled = cfg.welcomeEnabled ?? false;
    return new discord_js_1.ActionRowBuilder().addComponents(new discord_js_1.ButtonBuilder().setCustomId("welcome_toggle_on").setLabel("Enable").setEmoji("🟢")
        .setStyle(enabled ? discord_js_1.ButtonStyle.Success : discord_js_1.ButtonStyle.Secondary).setDisabled(enabled || !cfg.welcomeChannelId), new discord_js_1.ButtonBuilder().setCustomId("welcome_toggle_off").setLabel("Disable").setEmoji("🔴")
        .setStyle(!enabled ? discord_js_1.ButtonStyle.Danger : discord_js_1.ButtonStyle.Secondary).setDisabled(!enabled), new discord_js_1.ButtonBuilder().setCustomId("welcome_preview_btn").setLabel("Preview Message").setEmoji("👁️").setStyle(discord_js_1.ButtonStyle.Primary), (0, setupKit_1.dashboardButton)(guildId, "settings/welcome"));
}
