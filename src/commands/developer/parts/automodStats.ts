/**
 * /developer automod-stats: how many Discord AutoMod rules Thalor has created
 * across every server, toward the 100 Discord's "Uses AutoMod" badge needs.
 * Owner-only like the rest of /developer (checked in developer.ts).
 */
import { MessageFlags, SlashCommandSubcommandBuilder, type ChatInputCommandInteraction } from "discord.js";
import { countAegisRules, summarizeCounts, type GuildRuleCount } from "../../../services/discordAutomod/status";
import { replyPagedList } from "../../../utils/listPager";

export const automodStatsSubcommand = (sub: SlashCommandSubcommandBuilder) =>
  sub.setName("automod-stats").setDescription("Discord AutoMod rules Thalor made, per server, toward the AutoMod badge");

/** One line per server, most rules first. Pure. */
export function statsLines(rows: readonly GuildRuleCount[]): string[] {
  return [...rows]
    .sort((a, b) => (b.count ?? -1) - (a.count ?? -1))
    .map(r => `\`${r.guildId}\` **${r.name.replace(/[*_`~|]/g, "").slice(0, 60)}**: ${r.count ?? "?"}${r.note ? ` (${r.note})` : ""}`);
}

export async function handleAutomodStats(interaction: ChatInputCommandInteraction): Promise<void> {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const rows = await countAegisRules(interaction.client);
  const s = summarizeCounts(rows);
  await replyPagedList(interaction, {
    title: `🛡️ Thalor AutoMod rules: ${s.total}`,
    lines: statsLines(rows),
    empty: "Thalor isn't in any servers.",
    header: `${s.progress}\n${s.servers} server(s) with rules · ${s.unreadable} couldn't be read (Thalor lacks Manage Server there).`,
    perPage: 20,
    ephemeral: true,
  });
}
