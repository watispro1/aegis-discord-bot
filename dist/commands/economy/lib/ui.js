"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.STILL_RUNNING = void 0;
exports.formatDuration = formatDuration;
exports.waitText = waitText;
exports.readyText = readyText;
exports.balanceFields = balanceFields;
exports.economyEmbed = economyEmbed;
exports.sayPrivately = sayPrivately;
/**
 * Shared look and feel for the economy commands: one embed shape for every
 * result (title, line, Wallet/Bank fields, footer), friendly cooldown text,
 * and a private-error helper that works before or after a reply.
 * Lives in a subfolder so the command loader doesn't treat it as a command.
 */
const discord_js_1 = require("discord.js");
const economyLogic_1 = require("../../../services/economyLogic");
const economyDiscord_1 = require("../../../services/economyDiscord");
const embedStyle_1 = require("../../../utils/embedStyle");
const economyBeta_1 = require("../../../services/economyBeta");
/** "2d 4h", "2h 13m", "4m 10s", "12s". Never shorter than 1s. */
function formatDuration(ms) {
    const total = Math.max(1, Math.ceil(ms / 1000));
    const d = Math.floor(total / 86_400);
    const h = Math.floor((total % 86_400) / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    if (d > 0)
        return h > 0 ? `${d}d ${h}h` : `${d}d`;
    if (h > 0)
        return m > 0 ? `${h}h ${m}m` : `${h}h`;
    if (m > 0)
        return s > 0 && m < 10 ? `${m}m ${s}s` : `${m}m`;
    return `${s}s`;
}
/**
 * How long until a cooldown ends, for a private reply: "in **2h 13m** (<t:…:t>)".
 * The clock time renders in the reader's own timezone; a wait of a day or
 * more shows the date too.
 */
function waitText(retryAt, now = Date.now()) {
    const left = retryAt - now;
    if (left <= 0)
        return "now";
    const style = left >= 20 * 3_600_000 ? "f" : "t";
    return `in **${formatDuration(left)}** (<t:${Math.ceil(retryAt / 1000)}:${style}>)`;
}
/** "✅ Ready" or "⏳ 2h 13m · <t:…:R>" for status fields that stay on screen. */
function readyText(retryAt, command, now = Date.now()) {
    if (retryAt === null || retryAt <= now)
        return `✅ Ready, run \`/${command}\``;
    return `⏳ ${formatDuration(retryAt - now)} · <t:${Math.ceil(retryAt / 1000)}:R>`;
}
/** Wallet and Bank fields, in that order, for whichever are known. */
function balanceFields(cfg, b) {
    const fields = [];
    if (typeof b.wallet === "number")
        fields.push({ name: "👛 Wallet", value: (0, economyLogic_1.formatCoins)(cfg, b.wallet), inline: true });
    if (typeof b.bank === "number") {
        const cap = b.bankCap && b.bankCap > 0 ? ` / ${(0, economyLogic_1.formatCoins)(cfg, b.bankCap)}` : "";
        fields.push({ name: "🏦 Bank", value: `${(0, economyLogic_1.formatCoins)(cfg, b.bank)}${cap}`, inline: true });
    }
    return fields;
}
/** The one embed shape every economy result uses: balance first, then the command's own fields. */
function economyEmbed(cfg, r) {
    const embed = new discord_js_1.EmbedBuilder().setColor(embedStyle_1.COLORS[r.tone]);
    if (r.title)
        embed.setTitle(r.title);
    if (r.description)
        embed.setDescription(r.description);
    const fields = [...(r.balance ? balanceFields(cfg, r.balance) : []), ...(r.fields ?? [])];
    if (fields.length)
        embed.addFields(fields.slice(0, 25));
    // Every result carries the beta note, under the command's own footer when it has one.
    embed.setFooter((0, embedStyle_1.footer)(r.footer ? `${r.footer}\n${(0, economyBeta_1.betaFooterNote)()}` : (0, economyBeta_1.betaFooterNote)()));
    return embed;
}
/** Say something privately, whether or not the command already replied (e.g. after a confirmation prompt). */
async function sayPrivately(interaction, content) {
    if (interaction.deferred || interaction.replied) {
        await interaction.editReply({ content, embeds: [], components: [], allowedMentions: economyDiscord_1.NO_PINGS }).catch(() => null);
        return;
    }
    await interaction.reply({ content, flags: discord_js_1.MessageFlags.Ephemeral, allowedMentions: economyDiscord_1.NO_PINGS });
}
/** The message shown when another economy action of the same member is still running. */
exports.STILL_RUNNING = "⏳ Your last economy action is still finishing. Give it a second and run this again.";
