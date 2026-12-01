/**
 * /developer premium-grant and premium-revoke: bot owners hand out Premium
 * alpha access to a server that asked for it in the support server. The
 * caller (developer.ts) has already checked BOT_OWNER_IDS.
 */
import { ChatInputCommandInteraction, MessageFlags, type SlashCommandSubcommandBuilder } from "discord.js";
import { alphaGrantDays, DEFAULT_ALPHA_GRANT_DAYS, MAX_ALPHA_GRANT_DAYS } from "../../../config/premiumAlpha";
import { grantAlphaPremium, revokeAlphaPremium, type AlphaGrantResult } from "../../../services/premiumAlpha";
import { logger } from "../../../utils/logger";

export function premiumGrantSubcommand(sub: SlashCommandSubcommandBuilder): SlashCommandSubcommandBuilder {
  return sub
    .setName("premium-grant")
    .setDescription("Give a server Premium alpha access (bot owners only)")
    .addStringOption(o => o.setName("server").setDescription("Server ID").setRequired(true).setMinLength(17).setMaxLength(20))
    .addIntegerOption(o => o.setName("days").setDescription(`How long, in days (default ${DEFAULT_ALPHA_GRANT_DAYS})`).setMinValue(1).setMaxValue(MAX_ALPHA_GRANT_DAYS));
}

export function premiumRevokeSubcommand(sub: SlashCommandSubcommandBuilder): SlashCommandSubcommandBuilder {
  return sub
    .setName("premium-revoke")
    .setDescription("End a server's Premium alpha access now (bot owners only)")
    .addStringOption(o => o.setName("server").setDescription("Server ID").setRequired(true).setMinLength(17).setMaxLength(20));
}

/** The reply for a grant or revoke result. Pure. */
export function premiumGrantReply(kind: "grant" | "revoke", guildId: string, r: AlphaGrantResult): string {
  if (!r.ok) {
    return r.reason === "bad_guild" ? "That is not a server ID." : `Server \`${guildId}\` has no active alpha grant.`;
  }
  if (kind === "revoke") return `Premium alpha access for \`${guildId}\` has ended. Nothing the server made is deleted.`;
  const end = r.entitlement.cancelAt ?? r.entitlement.currentPeriodEnd;
  return `Premium alpha access is on for \`${guildId}\`${end ? ` until <t:${Math.floor(end.getTime() / 1000)}:D>` : ""}.`;
}

export async function handlePremiumGrant(interaction: ChatInputCommandInteraction, sub: string): Promise<boolean> {
  if (sub !== "premium-grant" && sub !== "premium-revoke") return false;
  const guildId = interaction.options.getString("server", true).trim();
  const kind = sub === "premium-grant" ? "grant" : "revoke";
  // Defer first: a slow database write would otherwise outlast Discord's 3-second reply window.
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  try {
    const result = kind === "grant"
      ? await grantAlphaPremium(guildId, interaction.user.id, alphaGrantDays(interaction.options.getInteger("days")))
      : await revokeAlphaPremium(guildId);
    if (result.ok) logger.info(`Premium alpha ${kind} for guild ${guildId} by ${interaction.user.id}`);
    await interaction.editReply({ content: premiumGrantReply(kind, guildId, result), allowedMentions: { parse: [] } });
  } catch (err) {
    logger.warn(`Premium alpha ${kind} failed for guild ${guildId}: ${err instanceof Error ? err.message : String(err)}`);
    await interaction.editReply({ content: "Couldn't save that right now. Check the database connection and try again." }).catch(() => null);
  }
  return true;
}
