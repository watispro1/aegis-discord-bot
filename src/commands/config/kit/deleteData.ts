/**
 * `/config delete-data`: the server owner deletes everything Thalor stores
 * about the server, after a confirmation. Only the owner, not other managers,
 * because it cannot be undone.
 */
import { plural } from "../../../utils/format";
import type { ChatInputCommandInteraction } from "discord.js";
import { requestConfirmation } from "../../../utils/confirmation";
import { logger } from "../../../utils/logger";
import { purgeOnRequest } from "../../../services/guildData/departures";
import { summarizePurge, type PurgeReport } from "../../../services/guildData/purge";

export const DELETE_DATA_PROMPT = [
  "**Delete everything Thalor stores about this server?**",
  "This removes settings, warnings, cases, staff notes, appeals, tickets, ModMail transcripts, Incident Mode reports, " +
    "economy balances and shop, giveaways, polls, suggestions, starboard, reminders and timed actions, automod and Trust Score data, " +
    "dashboard activity and Premium subscription records. A running Premium subscription's record stays until the subscription ends. It cannot be undone.",
  "Messages Thalor already posted in Discord stay; delete them in Discord. Thalor stays in the server with default settings.",
].join("\n\n");

/** The reply after a deletion. Pure. */
export function deleteDataResult(report: PurgeReport): string {
  const premiumKept = report.stores.some(s => s.store === "PremiumEntitlement" && s.skipped);
  const keptNote = premiumKept ? " The record of this server's running Premium subscription stays until it ends; cancel it in Discord, then run this again once it has ended." : "";
  if (report.complete) {
    const scope = premiumKept ? "" : " Thalor now has no stored data for this server beyond what it records from here on.";
    return `Deleted ${plural(report.total, "record")}.${scope}${keptNote}`;
  }
  const failed = report.stores.filter(s => s.error).map(s => s.store).join(", ");
  return `Deleted ${plural(report.total, "record")}, but some stores could not be cleared (${failed}). Thalor retries those automatically within the hour.${keptNote}`;
}

export async function runDeleteData(interaction: ChatInputCommandInteraction): Promise<void> {
  const guild = interaction.guild;
  if (!guild) return;
  if (interaction.user.id !== guild.ownerId) {
    await interaction.editReply({ content: "Only the server owner can delete this server's data." });
    return;
  }
  const answer = await requestConfirmation(interaction, { content: DELETE_DATA_PROMPT, confirmLabel: "Delete all server data", timeoutMs: 60_000 });
  if (answer !== "confirmed") return;

  await interaction.editReply({ content: "Deleting…", components: [] }).catch(() => null);
  const report = await purgeOnRequest(guild.id, interaction.user.id);
  logger.info(`Owner ${interaction.user.id} deleted data for ${guild.id}: ${summarizePurge(report)}`);
  await interaction.editReply({ content: deleteDataResult(report) });
}
