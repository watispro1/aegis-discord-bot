/**
 * /ping on the framework. The Refresh button is a versioned component owned
 * by whoever ran the command, so it keeps working after a restart instead of
 * expiring with an in-memory collector.
 */
import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  Colors,
  EmbedBuilder,
  MessageFlags,
  type Client,
} from "discord.js";
import mongoose from "mongoose";
import { defineCommand, defineComponent } from "mythicalpluginmk3";
import { footer } from "../../utils/embedStyle";
import { dashboardUrl, siteUrl } from "../../config/links";
import { databaseLatency, statusMonitor, uptimeRatio } from "../../services/statusMonitor";
import type { InfoConfig } from "./config";

export const PING_REFRESH = "ping-refresh";

/** Share of healthy heartbeat samples in the last 24 hours, as on the status page. */
export function uptime24h(nowMs = Date.now()): string {
  const r = uptimeRatio(statusMonitor().samples(), nowMs, 86_400_000);
  return r === null ? "collecting" : `${(Math.floor(r * 10000) / 100).toFixed(2)}%`;
}

/** A millisecond uptime as "2d 3h 4m", "3h 4m 5s" or "4m 5s". */
export function formatUptime(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (d > 0) return `${d}d ${h}h ${m}m`;
  if (h > 0) return `${h}h ${m}m ${sec}s`;
  return `${m}m ${sec}s`;
}

export function healthTier(ping: number): { label: string; emoji: string; color: number } {
  if (ping <= 0) return { label: "Connecting", emoji: "🟡", color: Colors.Yellow };
  if (ping < 100) return { label: "Excellent", emoji: "🟢", color: Colors.Green };
  if (ping < 200) return { label: "Good", emoji: "🟢", color: Colors.Green };
  if (ping < 350) return { label: "Degraded", emoji: "🟡", color: Colors.Yellow };
  return { label: "Unstable", emoji: "🔴", color: Colors.Red };
}

/** Bounded at 2 s, so a stalled database can't leave the command hanging. */
async function measureDb(): Promise<string> {
  if (mongoose.connection.readyState !== mongoose.ConnectionStates.connected) return "Disconnected";
  const ms = await databaseLatency();
  return ms === null ? "Timed out" : `${ms}ms`;
}

function tierText(label: string): string {
  if (label === "Excellent" || label === "Good") return "Gateway heartbeat and message latency are normal.";
  if (label === "Connecting") return "Still waiting for the first gateway heartbeat after a restart.";
  return "Discord is answering slowly right now; commands may lag. Live details are on the status page.";
}

export function pingEmbed(client: Client, roundtrip: number, wsPing: number, dbPing: string): EmbedBuilder {
  const tier = healthTier(wsPing);
  const memMb = (process.memoryUsage().heapUsed / 1024 / 1024).toFixed(1);
  return new EmbedBuilder()
    .setColor(tier.color)
    .setTitle("🏓 Pong! System Telemetry")
    .setDescription(`**Health Tier:** ${tier.emoji} **${tier.label}**\n${tierText(tier.label)}`)
    .addFields(
      { name: "⚡ Round-trip", value: `\`${roundtrip}ms\``, inline: true },
      { name: "📡 Gateway WS", value: `\`${wsPing}ms\``, inline: true },
      { name: "🗄️ MongoDB", value: `\`${dbPing}\``, inline: true },
      { name: "⏰ Bot Uptime", value: `\`${formatUptime(client.uptime ?? 0)}\``, inline: true },
      { name: "💾 Heap Memory", value: `\`${memMb} MB\``, inline: true },
      { name: "🌐 Servers", value: `\`${client.guilds.cache.size.toLocaleString()}\``, inline: true },
      { name: "📈 24h uptime", value: `\`${uptime24h()}\``, inline: true },
    )
    .setFooter({ ...footer(`Latency probe · ${tier.label}`), iconURL: client.user?.displayAvatarURL() })
    .setTimestamp();
}

export function pingButtons(refreshId: string, guildId: string | null): ActionRowBuilder<ButtonBuilder> {
  return new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId(refreshId).setLabel("Refresh").setStyle(ButtonStyle.Primary).setEmoji("🔄"),
    new ButtonBuilder().setLabel("Live Status").setStyle(ButtonStyle.Link).setURL(siteUrl("/status")).setEmoji("📊"),
    new ButtonBuilder().setLabel("Dashboard").setStyle(ButtonStyle.Link).setURL(dashboardUrl(guildId ?? undefined)).setEmoji("⚙️"),
  );
}

export const pingCommand = defineCommand<InfoConfig>({
  name: "ping",
  description: "Check Thalor's response time: round-trip, gateway heartbeat and database latency.",
  botPermissions: ["EmbedLinks"],
  cooldown: 1500,
  options: (b) => b.addBooleanOption((o) => o.setName("private").setDescription("Only you can see the reply (default: false)").setRequired(false)),
  async run(ctx) {
    const { interaction } = ctx;
    const isPrivate = interaction.options.getBoolean("private") ?? ctx.config.privateByDefault;
    const response = await interaction.reply({
      content: "🏓 Pinging gateway and database...",
      withResponse: true,
      ...(isPrivate ? { flags: MessageFlags.Ephemeral as const } : {}),
    });
    const sentAt = response.resource?.message?.createdTimestamp ?? Date.now();
    const roundtrip = Math.max(1, sentAt - interaction.createdTimestamp);
    const db = await measureDb();
    await interaction.editReply({
      content: null,
      embeds: [pingEmbed(interaction.client, roundtrip, Math.round(interaction.client.ws.ping), db)],
      components: [pingButtons(ctx.customId(PING_REFRESH, ctx.userId), interaction.guildId)],
    });
  },
});

export const pingRefresh = defineComponent<InfoConfig>({
  name: PING_REFRESH,
  version: 1,
  label: "/ping",
  ownerArg: 0,
  cooldown: 0,
  async run(ctx) {
    const i = ctx.interaction;
    if (!i.isButton()) return;
    const clickStart = Date.now();
    await i.deferUpdate();
    const db = await measureDb();
    const roundtrip = Math.max(1, Date.now() - clickStart);
    await i.editReply({
      embeds: [pingEmbed(i.client, roundtrip, Math.round(i.client.ws.ping), db)],
      components: [pingButtons(ctx.customId(PING_REFRESH, ctx.userId), i.guildId)],
    });
  },
});
