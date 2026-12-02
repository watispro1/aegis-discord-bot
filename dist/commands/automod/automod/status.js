"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.toggleId = exports.TOGGLE_BUTTONS = void 0;
exports.toggleKeyFromId = toggleKeyFromId;
exports.buildStatusPayload = buildStatusPayload;
/** The /automod status card and its quick-toggle buttons. */
const discord_js_1 = require("discord.js");
const automodExempt_1 = require("../../../services/automodExempt");
const onOff = (on) => (on ? "✅ On" : "❌ Off");
/** Rules with a quick-toggle button, in button order; five per row. */
exports.TOGGLE_BUTTONS = [
    { key: "words", label: "Words", emoji: "🔤" },
    { key: "links", label: "Links", emoji: "🔗" },
    { key: "invites", label: "Invites", emoji: "✉️" },
    { key: "mentions", label: "Mentions", emoji: "📢" },
    { key: "spam", label: "Spam", emoji: "⚡" },
    { key: "duplicates", label: "Duplicates", emoji: "🔁" },
    { key: "caps", label: "Caps", emoji: "🔠" },
    { key: "emoji", label: "Emoji", emoji: "😀" },
];
const toggleId = (key) => `am_toggle_${key}`;
exports.toggleId = toggleId;
function toggleKeyFromId(customId) {
    return exports.TOGGLE_BUTTONS.find(b => (0, exports.toggleId)(b.key) === customId)?.key ?? null;
}
function buildStatusPayload(cfg) {
    const exemptRoles = cfg.exemptRoleIds.map(id => `<@&${id}>`).join(", ") || "None";
    const exemptChannels = cfg.exemptChannelIds.map(id => `<#${id}>`).join(", ") || "None";
    const domains = cfg.links.allowedDomains.length ? ` · Allowed: ${cfg.links.allowedDomains.slice(0, 8).join(", ")}${cfg.links.allowedDomains.length > 8 ? ` +${cfg.links.allowedDomains.length - 8}` : ""}` : "";
    const codes = cfg.invites.allowedCodes.length ? ` · ${cfg.invites.allowedCodes.length} allowed code(s)` : "";
    const perRule = (0, automodExempt_1.perRuleExemptionLines)(cfg);
    const embed = new discord_js_1.EmbedBuilder()
        .setColor(0x5865F2)
        .setTitle("🛡️ Automod Settings")
        .setDescription(`Use the buttons to switch rules on or off. Timeouts last **${cfg.timeoutMinutes} minute(s)** (\`/automod timeout\`).`)
        .addFields({ name: "🔤 Blocked Words", value: `${onOff(cfg.words.enabled)} (${cfg.words.list.length} words) · \`${cfg.words.action}\``, inline: false }, { name: "🔗 Links", value: `${onOff(cfg.links.enabled)} · \`${cfg.links.action}\`${domains}`.slice(0, 1024), inline: false }, { name: "✉️ Invites", value: `${onOff(cfg.invites.enabled)} · \`${cfg.invites.action}\`${codes}`, inline: true }, { name: "📢 Mention Spam", value: `${onOff(cfg.mentions.enabled)} (limit ${cfg.mentions.threshold}) · \`${cfg.mentions.action}\``, inline: true }, { name: "⚡ Message Spam", value: `${onOff(cfg.spam.enabled)} (${cfg.spam.maxMessages} msg / ${cfg.spam.windowSeconds}s) · \`${cfg.spam.action}\``, inline: true }, { name: "🔁 Duplicates", value: `${onOff(cfg.duplicates.enabled)} (${cfg.duplicates.maxRepeats} copies / ${cfg.duplicates.windowSeconds}s) · \`${cfg.duplicates.action}\``, inline: true }, { name: "🔠 Caps & Floods", value: `${onOff(cfg.caps.enabled)} (${cfg.caps.threshold}% uppercase) · \`${cfg.caps.action}\``, inline: true }, { name: "😀 Emoji & Zalgo", value: `${onOff(cfg.emoji.enabled)} (over ${cfg.emoji.maxEmoji}${cfg.emoji.zalgo ? ", zalgo" : ""}) · \`${cfg.emoji.action}\``, inline: true }, { name: "🛡️ Exempt Roles", value: exemptRoles.slice(0, 1024), inline: false }, { name: "📌 Exempt Channels", value: exemptChannels.slice(0, 1024), inline: false }, ...(perRule.length ? [{ name: "🎯 Per-rule exemptions", value: perRule.join("\n").slice(0, 1024), inline: false }] : []))
        .setTimestamp();
    const rows = [];
    for (let i = 0; i < exports.TOGGLE_BUTTONS.length; i += 5) {
        rows.push(new discord_js_1.ActionRowBuilder().addComponents(exports.TOGGLE_BUTTONS.slice(i, i + 5).map(b => new discord_js_1.ButtonBuilder()
            .setCustomId((0, exports.toggleId)(b.key))
            .setLabel(`${b.label} (${cfg[b.key].enabled ? "ON" : "OFF"})`)
            .setStyle(cfg[b.key].enabled ? discord_js_1.ButtonStyle.Success : discord_js_1.ButtonStyle.Secondary)
            .setEmoji(b.emoji))));
    }
    return { embed, rows };
}
