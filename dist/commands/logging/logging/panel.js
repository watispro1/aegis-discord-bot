"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.LOG_CATEGORY_CHOICES = exports.LOG_CATEGORIES = void 0;
exports.isLogCategoryKey = isLogCategoryKey;
exports.categoryLabel = categoryLabel;
exports.fullCategoryMap = fullCategoryMap;
exports.buildLoggingEmbed = buildLoggingEmbed;
exports.buildLoggingButtons = buildLoggingButtons;
exports.testLogEntry = testLogEntry;
exports.testFailureReason = testFailureReason;
/** The /logging status card, its buttons, and the test entry. Pure builders, tested without Discord. */
const discord_js_1 = require("discord.js");
const logging_1 = require("../../../services/logging");
const setupKit_1 = require("../../config/kit/setupKit");
/** What gets logged in each category. */
exports.LOG_CATEGORIES = [
    { key: "modActions", label: "Mod Actions", emoji: "🛡️", desc: "Bans, kicks, warns, timeouts" },
    { key: "memberJoins", label: "Member Joins", emoji: "📥", desc: "New member join events" },
    { key: "memberLeaves", label: "Member Leaves", emoji: "📤", desc: "Member leave/kick/ban departures" },
    { key: "messageEdits", label: "Message Edits", emoji: "✏️", desc: "Edited message content (before/after)" },
    { key: "messageDeletes", label: "Msg Deletes", emoji: "🗑️", desc: "Deleted messages and bulk purges" },
    { key: "roleChanges", label: "Role Changes", emoji: "🎭", desc: "Member role additions and removals" },
    { key: "channelEvents", label: "Channel Events", emoji: "📌", desc: "Channel creates, deletes, renames" },
    { key: "voiceEvents", label: "Voice Activity", emoji: "🔊", desc: "Voice channel joins, leaves and moves (off by default)" },
];
exports.LOG_CATEGORY_CHOICES = exports.LOG_CATEGORIES.map(c => ({ name: c.label, value: c.key }));
function isLogCategoryKey(value) {
    return exports.LOG_CATEGORIES.some(c => c.key === value);
}
function categoryLabel(key) {
    return exports.LOG_CATEGORIES.find(c => c.key === key)?.label ?? key;
}
/** Every category's current on/off value, filling defaults, so one can be flipped without touching the rest. */
function fullCategoryMap(cats) {
    return Object.fromEntries(exports.LOG_CATEGORIES.map(c => [c.key, (0, logging_1.isLogCategoryOn)(cats, c.key)]));
}
function buildLoggingEmbed(cfg) {
    const enabled = cfg.loggingEnabled ?? false;
    const catLines = exports.LOG_CATEGORIES.map(c => {
        const on = (0, logging_1.isLogCategoryOn)(cfg.logCategories, c.key);
        const own = cfg.logChannels?.[c.key];
        return `${c.emoji} **${c.label}** — ${on ? "✅ On" : "❌ Off"}${own ? ` → <#${own}>` : ""}\n> ${c.desc}`;
    }).join("\n");
    const warning = enabled && !cfg.loggingChannelId ? "\n⚠️ Logging is on but no channel is set, so nothing is posted. Run `/logging channel`." : "";
    return new discord_js_1.EmbedBuilder()
        .setColor(enabled && cfg.loggingChannelId ? 0x3498DB : 0xED4245)
        .setTitle("📋 Logging Configuration")
        .setDescription(`Use the buttons to switch categories on or off.${warning}`)
        .addFields({ name: "🟢 Status", value: enabled ? "**Enabled**" : "**Disabled**", inline: true }, { name: "📌 Channel", value: cfg.loggingChannelId ? `<#${cfg.loggingChannelId}>` : "❌ Not set", inline: true }, { name: "📊 Log Events", value: catLines.slice(0, 1024), inline: false })
        .setFooter({ text: "Per-category channels can be set on the dashboard." })
        .setTimestamp();
}
function buildLoggingButtons(cfg, guildId) {
    const enabled = cfg.loggingEnabled ?? false;
    const rows = [];
    for (let i = 0; i < exports.LOG_CATEGORIES.length; i += 4) {
        rows.push(new discord_js_1.ActionRowBuilder().addComponents(exports.LOG_CATEGORIES.slice(i, i + 4).map(c => new discord_js_1.ButtonBuilder()
            .setCustomId(`log_cat_${c.key}`)
            .setLabel(c.label)
            .setEmoji(c.emoji)
            .setStyle((0, logging_1.isLogCategoryOn)(cfg.logCategories, c.key) ? discord_js_1.ButtonStyle.Success : discord_js_1.ButtonStyle.Secondary))));
    }
    rows.push(new discord_js_1.ActionRowBuilder().addComponents(new discord_js_1.ButtonBuilder()
        .setCustomId("log_toggle_master")
        .setLabel(enabled ? "Disable Logging" : "Enable Logging")
        .setStyle(enabled ? discord_js_1.ButtonStyle.Danger : discord_js_1.ButtonStyle.Success)
        .setEmoji(enabled ? "🔴" : "🟢")
        .setDisabled(!enabled && !cfg.loggingChannelId), new discord_js_1.ButtonBuilder()
        .setCustomId("log_send_test")
        .setLabel("Send Test Log")
        .setStyle(discord_js_1.ButtonStyle.Primary)
        .setEmoji("🔔")
        .setDisabled(!cfg.loggingChannelId || !enabled), (0, setupKit_1.dashboardButton)(guildId, "settings/logging")));
    return rows;
}
/** The test entry posted to the log. */
function testLogEntry(userId, category) {
    return {
        title: "🔔 Test Log Entry",
        color: 0x5865F2,
        description: `This is a test log entry sent by <@${userId}>${category ? ` for **${categoryLabel(category)}**` : ""}.\n\nIf you see this, logging is configured correctly ✅`,
    };
}
/** Why a test entry wasn't posted, given the saved settings. */
function testFailureReason(cfg, category) {
    if (!cfg.loggingChannelId)
        return "❌ No logging channel set. Use `/logging channel` first.";
    if (!cfg.loggingEnabled)
        return "❌ Logging is switched off. Turn it on with `/logging toggle enabled:True`.";
    if (category && !(0, logging_1.isLogCategoryOn)(cfg.logCategories, category))
        return `❌ **${categoryLabel(category)}** logging is off. Switch it on with \`/logging category\` or the \`/logging status\` buttons.`;
    const target = (category && cfg.logChannels?.[category]) || cfg.loggingChannelId;
    return `❌ Aegis couldn't post in <#${target}>. Check it still exists and that Aegis has **View Channel**, **Send Messages** and **Embed Links** there.`;
}
