import { isPremiumQuick } from "../../services/premium";
import { fitLines } from "../../utils/safeText";
import { plural, troubleshootingUrl, TroubleshootingTopic } from "../../utils/format";
import { SlashCommandBuilder, ChatInputCommandInteraction, PermissionFlagsBits, PermissionsBitField, EmbedBuilder, MessageFlags } from "discord.js";
import { Command } from "../../types/discord";
import { getGuildConfig } from "../../services/configuration";
import { AUTOMOD_RULE_SHORT_LABELS, enabledAutomodRules, getAutomodConfig } from "../../services/automod";
import { isObfuscatedChannel, hiddenChannelMessage } from "../../utils/channels";
import { botPermissionBitfield } from "../../web/catalogPermissions";
import { BOT_PERMISSION_WHY } from "../../permissions/botPermissionGuide";
import { COLORS, footer, permissionName } from "../../utils/embedStyle";
import { guildInviteLink } from "../../config/links";
import { commands } from "../loader";
import { getStarboardConfig } from "../../services/starboard";
import { mediaSafetySummary } from "../../services/mediaSafety";
import { getTicketSettings } from "../../services/ticketSettings";
import { getVerificationConfig } from "../../services/verificationService";
import { checkConfiguredChannels, checkModmailChannel, configuredChannels, fitField } from "../../services/channelAccess";
import { dashboardButton } from "./kit/setupKit";
import { ActionRowBuilder, ButtonBuilder, ButtonStyle } from "discord.js";

/**
 * One line per permission the invite asks for (✅/❌ with what it is for),
 * and the flag names Thalor lacks. Exported for tests.
 */
export function invitePermissionReport(have: Pick<PermissionsBitField, "has">): { lines: string; missing: string[] } {
  const flags = new PermissionsBitField(botPermissionBitfield()).toArray();
  const missing = flags.filter(f => !have.has(f));
  const render = (withWhy: boolean) => flags
    .map(f => have.has(f) ? `✅ ${permissionName(f)}` : `❌ ${permissionName(f)}${withWhy ? ` — ${BOT_PERMISSION_WHY[f] ?? "needed by some commands"}` : ""}`)
    .join("\n");
  const detailed = render(true);
  // An embed field holds 1024 characters; drop the reasons before cutting a line.
  return { lines: detailed.length <= 1024 ? detailed : render(false), missing };
}

/**
 * Where Thalor's highest role sits, for /diagnostics: how many roles members
 * can hold are above it (Thalor can't moderate anyone holding one). Pure.
 */
export function rolePositionReport(botTop: { name: string; position: number }, roles: ReadonlyArray<{ name: string; position: number; managed: boolean; id: string }>, everyoneId: string): { line: string; above: string[] } {
  const above = roles
    .filter(r => r.id !== everyoneId && !r.managed && r.position > botTop.position)
    .sort((a, b) => b.position - a.position)
    .map(r => r.name);
  if (!above.length) return { line: `✅ **@${botTop.name}** is above every member role, so Thalor can moderate anyone but the owner.`, above };
  const shown = above.slice(0, 5).map(n => `@${n}`).join(", ");
  return {
    line: `⚠️ ${plural(above.length, "role")} ${above.length === 1 ? "is" : "are"} above **@${botTop.name}** (${shown}${above.length > 5 ? ", …" : ""}). Thalor can't ban, kick, time out or change roles for members who hold ${above.length === 1 ? "it" : "them"}.`,
    above,
  };
}

/** A recommendation with a link to the troubleshooting section that explains the fix. Pure. */
export function recommendation(text: string, topic?: TroubleshootingTopic): string {
  return topic ? `• ${text} [How to fix](${troubleshootingUrl(topic)})` : `• ${text}`;
}

export const command: Command = {
  data: new SlashCommandBuilder()
    .setName("diagnostics")
    .setDescription("Check Thalor's permissions and every module's channels, with fixes for anything wrong.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),

  guildOnly: true,
  userPermissions: [PermissionFlagsBits.ManageGuild],

  execute: async (interaction: ChatInputCommandInteraction) => {
    const guild = interaction.guild!;
    const botMember = guild.members.me ?? await guild.members.fetchMe().catch(() => null);

    if (!botMember) {
      await interaction.reply({ content: "❌ Thalor couldn't read its own member in this server. Try again in a moment; if it keeps failing, re-invite Thalor.", flags: MessageFlags.Ephemeral });
      return;
    }

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const [guildConfig, automodConfig, starboard, tickets, verification, premium] = await Promise.all([
      getGuildConfig(guild.id), getAutomodConfig(guild.id),
      getStarboardConfig(guild.id).catch(() => null), getTicketSettings(guild.id).catch(() => null), getVerificationConfig(guild.id).catch(() => null),
      isPremiumQuick(guild.id),
    ]);
    const channels = configuredChannels({ guild: guildConfig, starboard, ticketLogChannelId: tickets?.logChannelId ?? null, verification });
    const [channelProblems, modmailStatus] = await Promise.all([
      checkConfiguredChannels(guild, botMember, channels),
      checkModmailChannel(guild, botMember, guildConfig.modmail),
    ]);

    // Permissions: exactly the set the invite asks for, so a fresh
    // invite with the default permissions reports nothing missing.
    const { lines: permissionsCheck, missing: missingFlags } = invitePermissionReport(botMember.permissions);
    const missingPermissions = missingFlags.length > 0;

    let loggingStatus = "❌ Not configured";
    if (guildConfig.loggingEnabled && guildConfig.loggingChannelId) {
      const channel = guild.channels.cache.get(guildConfig.loggingChannelId)
        ?? await guild.channels.fetch(guildConfig.loggingChannelId).catch(() => null);
      if (isObfuscatedChannel(channel)) {
        loggingStatus = `⚠️ Configured but ${hiddenChannelMessage(guildConfig.loggingChannelId)}`;
      } else if (channel && "permissionsFor" in channel) {
        const canSend = channel.permissionsFor(botMember)?.has([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.EmbedLinks]);
        loggingStatus = canSend ? `✅ Configured (<#${channel.id}>)` : `⚠️ Configured (<#${channel.id}>) but missing Send Messages or Embed Links`;
      } else {
        loggingStatus = `⚠️ Configured but channel was deleted`;
      }
    }

    let welcomeStatus = "❌ Not configured";
    if (guildConfig.welcomeEnabled && guildConfig.welcomeChannelId) {
      const channel = guild.channels.cache.get(guildConfig.welcomeChannelId)
        ?? await guild.channels.fetch(guildConfig.welcomeChannelId).catch(() => null);
      if (isObfuscatedChannel(channel)) {
        welcomeStatus = `⚠️ Configured but ${hiddenChannelMessage(guildConfig.welcomeChannelId)}`;
      } else if (channel && "permissionsFor" in channel) {
        const canSend = channel.permissionsFor(botMember)?.has([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages]);
        welcomeStatus = canSend ? `✅ Configured (<#${channel.id}>)` : `⚠️ Configured (<#${channel.id}>) but missing Send Messages permission`;
      } else {
        welcomeStatus = `⚠️ Configured but channel was deleted`;
      }
    }

    let welcomeRoleStatus = "ℹ️ Not configured";
    if (guildConfig.welcomeRoleId) {
      const role = guild.roles.cache.get(guildConfig.welcomeRoleId)
        ?? await guild.roles.fetch(guildConfig.welcomeRoleId).catch(() => null);
      welcomeRoleStatus = !role
        ? "⚠️ Configured role was deleted"
        : !role.editable
          ? `⚠️ <@&${role.id}> is above my role`
          : `✅ Configured (<@&${role.id}>)`;
    }

    const automodRules = enabledAutomodRules(automodConfig);
    const automodStatus = automodRules.length
      ? `✅ Active (Rules enabled: ${automodRules.map(k => AUTOMOD_RULE_SHORT_LABELS[k]).join(", ")})`
      : "❌ All rules disabled";

    const ping = Math.round(interaction.client.ws.ping);
    const roleReport = rolePositionReport(
      { name: botMember.roles.highest.name, position: botMember.roles.highest.position },
      [...guild.roles.cache.values()].map(r => ({ id: r.id, name: r.name, position: r.position, managed: r.managed })),
      guild.id,
    );
    const commandsSynced = commands.size;
    const embedColor = missingPermissions ? COLORS.danger : (channelProblems.length || !guildConfig.loggingEnabled ? COLORS.warn : COLORS.ok);

    const embed = new EmbedBuilder()
      .setColor(embedColor)
      .setTitle("🛠️ Server Diagnostics & Setup")
      .setDescription("Here is the current status of the bot's configuration in this server.")
      .setFooter(footer("Run /diagnostics again after a change"))
      .setTimestamp()
      .addFields(
        { name: "Bot Permissions", value: permissionsCheck, inline: false },
        { name: "📡 Gateway Ping", value: `\`${ping}ms\`${ping > 500 ? " ⚠️ slow" : ""}`, inline: true },
        { name: "📚 Commands Loaded", value: `**${commandsSynced}** slash commands`, inline: true },
        { name: "Logging Channel", value: loggingStatus, inline: true },
        { name: "Welcome Channel", value: welcomeStatus, inline: true },
        { name: "Welcome Role", value: welcomeRoleStatus, inline: true },
        { name: "Automod", value: automodStatus, inline: false },
        { name: "Role position", value: roleReport.line.slice(0, 1024), inline: false },
        { name: "Premium", value: premium ? "✨ Active on this server" : "Free plan · `/premium` shows what it adds", inline: true },
        {
          name: "Channel access",
          value: channels.length === 0
            ? "ℹ️ No module is set to post in a channel yet."
            : channelProblems.length ? fitField(channelProblems) : `✅ Thalor can view, post and embed in all ${channels.length} configured channel${channels.length === 1 ? "" : "s"}.`,
          inline: false,
        },
        ...(modmailStatus ? [{ name: "ModMail staff channel", value: modmailStatus, inline: false }] : []),
        { name: "Flagged media", value: mediaSafetySummary(guildConfig.mediaSafety), inline: false },
      );

    const recommendations: string[] = [];
    if (missingPermissions) {
      recommendations.push(recommendation(`Give Thalor's role ${missingFlags.map(f => `**${permissionName(f)}**`).join(", ")} (Server Settings → Roles → Thalor), or approve them with the button below.`, "hierarchy"));
    }
    if (roleReport.above.length) {
      recommendations.push(recommendation(`Drag **@${botMember.roles.highest.name}** above the roles it should moderate (Server Settings → Roles).`, "hierarchy"));
    }
    if (guildConfig.loggingEnabled && !guildConfig.loggingChannelId) {
      recommendations.push(recommendation("Logging is on but has no channel. Pick one with `/logging channel`.", "logging"));
    } else if (!guildConfig.loggingEnabled || !guildConfig.loggingChannelId) {
      recommendations.push(recommendation("Set up a logging channel using `/logging channel`.", "logging"));
    } else if (loggingStatus.startsWith("⚠️")) {
      recommendations.push(recommendation("Fix the logging channel shown above, or entries are dropped.", "logging"));
    }
    if (channelProblems.length) {
      recommendations.push(recommendation("Fix the channels under **Channel access**. From 16 November 2026 Discord hides channels from bots without **View Channel**, so Thalor stops seeing them entirely.", "hierarchy"));
    }
    if (modmailStatus?.startsWith("⚠️")) {
      recommendations.push(recommendation("Give Thalor the permissions listed under **ModMail staff channel**, or members' DMs can't reach staff.", "tickets"));
    }
    if (welcomeRoleStatus.startsWith("⚠️")) {
      recommendations.push(recommendation("Fix the welcome role: it was deleted or sits above Thalor's role, so new members don't get it.", "hierarchy"));
    }
    if (!automodRules.length) {
      recommendations.push(recommendation("Enable some automod features using `/automod <rule> toggle`.", "automod"));
    }
    if (ping > 500) {
      recommendations.push(recommendation(`Discord is answering slowly right now (${ping}ms). Commands may lag; check the status page if it lasts.`));
    }

    if (recommendations.length > 0) {
      embed.addFields({ name: `Recommendations (${recommendations.length})`, value: fitLines(recommendations, recommendations.length, 1024), inline: false });
    } else {
      embed.addFields({ name: "Recommendations", value: "✅ Everything looks good!", inline: false });
    }

    const links = new ActionRowBuilder<ButtonBuilder>().addComponents(
      dashboardButton(guild.id, ""),
      ...(missingPermissions ? [new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel("Approve missing permissions").setURL(guildInviteLink(guild.id))] : []),
      new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel("Troubleshooting").setEmoji("🧰").setURL(troubleshootingUrl()),
    );
    await interaction.editReply({ embeds: [embed], components: [links] });
  },
};

