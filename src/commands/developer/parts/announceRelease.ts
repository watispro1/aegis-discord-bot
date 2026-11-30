/**
 * /developer announce-release: post a release's notes to the release-notes
 * channel again, for when the startup post failed or was deleted. Owner-only
 * like the rest of /developer (checked in developer.ts).
 */
import { MessageFlags, SlashCommandSubcommandBuilder, type ChatInputCommandInteraction } from "discord.js";
import { announceConfig } from "../../../services/releaseAnnounce/config";
import { announceDeps, resolveChannel } from "../../../services/releaseAnnounce/discord";
import { announceManually, type AnnounceResult } from "../../../services/releaseAnnounce/service";

export const announceReleaseSubcommand = (sub: SlashCommandSubcommandBuilder) =>
  sub.setName("announce-release").setDescription("Post a release's notes to the release-notes channel again")
    .addStringOption(o => o.setName("version").setDescription("Version such as 3.16.0 (default: the running version)").setMaxLength(20));

/** The owner's reply for a result. Pure. */
export function announceReply(result: AnnounceResult): string {
  return `${result.status === "posted" ? "✅" : "⚠️"} ${result.detail}`;
}

export async function handleAnnounceRelease(interaction: ChatInputCommandInteraction): Promise<void> {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const config = announceConfig();
  const found = await resolveChannel(interaction.client, config);
  if ("skip" in found) {
    await interaction.editReply({ content: `⚠️ Nothing posted: ${found.skip}.`, allowedMentions: { parse: [] } });
    return;
  }
  const result = await announceManually(announceDeps(interaction.client, found.channel, config), interaction.options.getString("version"));
  await interaction.editReply({ content: announceReply(result), allowedMentions: { parse: [] } });
}
