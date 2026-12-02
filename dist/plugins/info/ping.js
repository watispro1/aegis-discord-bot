"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.pingRefresh = exports.pingCommand = exports.PING_REFRESH = void 0;
exports.uptime24h = uptime24h;
exports.formatUptime = formatUptime;
exports.healthTier = healthTier;
exports.pingEmbed = pingEmbed;
exports.pingButtons = pingButtons;
/**
 * /ping on the framework. The Refresh button is a versioned component owned
 * by whoever ran the command, so it keeps working after a restart instead of
 * expiring with an in-memory collector.
 */
const discord_js_1 = require("discord.js");
const mongoose_1 = __importDefault(require("mongoose"));
const mythicalpluginmk3_1 = require("mythicalpluginmk3");
const embedStyle_1 = require("../../utils/embedStyle");
const links_1 = require("../../config/links");
const statusMonitor_1 = require("../../services/statusMonitor");
exports.PING_REFRESH = "ping-refresh";
/** Share of healthy heartbeat samples in the last 24 hours, as on the status page. */
function uptime24h(nowMs = Date.now()) {
    const r = (0, statusMonitor_1.uptimeRatio)((0, statusMonitor_1.statusMonitor)().samples(), nowMs, 86_400_000);
    return r === null ? "collecting" : `${(Math.floor(r * 10000) / 100).toFixed(2)}%`;
}
/** A millisecond uptime as "2d 3h 4m", "3h 4m 5s" or "4m 5s". */
function formatUptime(ms) {
    const s = Math.max(0, Math.floor(ms / 1000));
    const d = Math.floor(s / 86400);
    const h = Math.floor((s % 86400) / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = s % 60;
    if (d > 0)
        return `${d}d ${h}h ${m}m`;
    if (h > 0)
        return `${h}h ${m}m ${sec}s`;
    return `${m}m ${sec}s`;
}
function healthTier(ping) {
    if (ping <= 0)
        return { label: "Connecting", emoji: "🟡", color: discord_js_1.Colors.Yellow };
    if (ping < 100)
        return { label: "Excellent", emoji: "🟢", color: discord_js_1.Colors.Green };
    if (ping < 200)
        return { label: "Good", emoji: "🟢", color: discord_js_1.Colors.Green };
    if (ping < 350)
        return { label: "Degraded", emoji: "🟡", color: discord_js_1.Colors.Yellow };
    return { label: "Unstable", emoji: "🔴", color: discord_js_1.Colors.Red };
}
/** Bounded at 2 s, so a stalled database can't leave the command hanging. */
async function measureDb() {
    if (mongoose_1.default.connection.readyState !== mongoose_1.default.ConnectionStates.connected)
        return "Disconnected";
    const ms = await (0, statusMonitor_1.databaseLatency)();
    return ms === null ? "Timed out" : `${ms}ms`;
}
function tierText(label) {
    if (label === "Excellent" || label === "Good")
        return "Gateway heartbeat and message latency are normal.";
    if (label === "Connecting")
        return "Still waiting for the first gateway heartbeat after a restart.";
    return "Discord is answering slowly right now; commands may lag. Live details are on the status page.";
}
function pingEmbed(client, roundtrip, wsPing, dbPing) {
    const tier = healthTier(wsPing);
    const memMb = (process.memoryUsage().heapUsed / 1024 / 1024).toFixed(1);
    return new discord_js_1.EmbedBuilder()
        .setColor(tier.color)
        .setTitle("🏓 Pong! System Telemetry")
        .setDescription(`**Health Tier:** ${tier.emoji} **${tier.label}**\n${tierText(tier.label)}`)
        .addFields({ name: "⚡ Round-trip", value: `\`${roundtrip}ms\``, inline: true }, { name: "📡 Gateway WS", value: `\`${wsPing}ms\``, inline: true }, { name: "🗄️ MongoDB", value: `\`${dbPing}\``, inline: true }, { name: "⏰ Bot Uptime", value: `\`${formatUptime(client.uptime ?? 0)}\``, inline: true }, { name: "💾 Heap Memory", value: `\`${memMb} MB\``, inline: true }, { name: "🌐 Servers", value: `\`${client.guilds.cache.size.toLocaleString()}\``, inline: true }, { name: "📈 24h uptime", value: `\`${uptime24h()}\``, inline: true })
        .setFooter({ ...(0, embedStyle_1.footer)(`Latency probe · ${tier.label}`), iconURL: client.user?.displayAvatarURL() })
        .setTimestamp();
}
function pingButtons(refreshId, guildId) {
    return new discord_js_1.ActionRowBuilder().addComponents(new discord_js_1.ButtonBuilder().setCustomId(refreshId).setLabel("Refresh").setStyle(discord_js_1.ButtonStyle.Primary).setEmoji("🔄"), new discord_js_1.ButtonBuilder().setLabel("Live Status").setStyle(discord_js_1.ButtonStyle.Link).setURL((0, links_1.siteUrl)("/status")).setEmoji("📊"), new discord_js_1.ButtonBuilder().setLabel("Dashboard").setStyle(discord_js_1.ButtonStyle.Link).setURL((0, links_1.dashboardUrl)(guildId ?? undefined)).setEmoji("⚙️"));
}
exports.pingCommand = (0, mythicalpluginmk3_1.defineCommand)({
    name: "ping",
    description: "Check Aegis's response time: round-trip, gateway heartbeat and database latency.",
    botPermissions: ["EmbedLinks"],
    cooldown: 1500,
    options: (b) => b.addBooleanOption((o) => o.setName("private").setDescription("Only you can see the reply (default: false)").setRequired(false)),
    async run(ctx) {
        const { interaction } = ctx;
        const isPrivate = interaction.options.getBoolean("private") ?? ctx.config.privateByDefault;
        const response = await interaction.reply({
            content: "🏓 Pinging gateway and database...",
            withResponse: true,
            ...(isPrivate ? { flags: discord_js_1.MessageFlags.Ephemeral } : {}),
        });
        const sentAt = response.resource?.message?.createdTimestamp ?? Date.now();
        const roundtrip = Math.max(1, sentAt - interaction.createdTimestamp);
        const db = await measureDb();
        await interaction.editReply({
            content: null,
            embeds: [pingEmbed(interaction.client, roundtrip, Math.round(interaction.client.ws.ping), db)],
            components: [pingButtons(ctx.customId(exports.PING_REFRESH, ctx.userId), interaction.guildId)],
        });
    },
});
exports.pingRefresh = (0, mythicalpluginmk3_1.defineComponent)({
    name: exports.PING_REFRESH,
    version: 1,
    label: "/ping",
    ownerArg: 0,
    cooldown: 0,
    async run(ctx) {
        const i = ctx.interaction;
        if (!i.isButton())
            return;
        const clickStart = Date.now();
        await i.deferUpdate();
        const db = await measureDb();
        const roundtrip = Math.max(1, Date.now() - clickStart);
        await i.editReply({
            embeds: [pingEmbed(i.client, roundtrip, Math.round(i.client.ws.ping), db)],
            components: [pingButtons(ctx.customId(exports.PING_REFRESH, ctx.userId), i.guildId)],
        });
    },
});
