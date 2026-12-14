/**
 * /vote: the top.gg vote link, when the user can vote again, and the voter
 * perk. Run in a server with the economy on, it also claims the user's
 * unclaimed vote bonus into their wallet there (once per vote).
 */
import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  InteractionContextType,
  MessageFlags,
  SlashCommandBuilder,
  type ChatInputCommandInteraction,
} from "discord.js";
import type { Command } from "../../types/discord";
import { economy } from "../../services/economyService";
import { COLORS, footer } from "../../utils/embedStyle";
import { logger } from "../../utils/logger";
import {
  claimVotePerk,
  voteStatusLines,
  voteStore,
  votePerkConfig,
  voteUrl,
  type ClaimResult,
  type PerkEconomy,
} from "../../services/topggVotes";

/** The economy the claim pays into; tests replace it. */
function botEconomy(): PerkEconomy {
  return economy();
}
let perkEconomy: () => PerkEconomy = botEconomy;
export function setVotePerkEconomy(next: (() => PerkEconomy) | null): void {
  perkEconomy = next ?? botEconomy;
}

export const command: Command = {
  data: new SlashCommandBuilder()
    .setName("vote")
    .setDescription(
      "Vote for Thalor on top.gg, see when you can vote again, and claim your voter bonus.",
    )
    .setContexts(InteractionContextType.Guild, InteractionContextType.BotDM),
  category: "general",
  async execute(interaction: ChatInputCommandInteraction) {
    const botId = interaction.client.user?.id ?? process.env.DISCORD_APPLICATION_ID ?? "";
    const perk = votePerkConfig();
    const store = voteStore();
    let claim: ClaimResult;
    try {
      claim = await claimVotePerk(
        store,
        perkEconomy(),
        perk,
        interaction.user.id,
        interaction.guildId,
      );
    } catch (err) {
      logger.warn("/vote: bonus claim failed", err);
      claim = { status: "failed" };
    }
    const record = await store.get(interaction.user.id).catch(() => null);
    const embed = new EmbedBuilder()
      .setColor(COLORS.brand)
      .setTitle("🗳️ Vote for Thalor")
      .setDescription(voteStatusLines(record, perk, claim, Date.now()).join("\n"))
      .setFooter(footer("Votes help more servers find Thalor"));
    const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder()
        .setStyle(ButtonStyle.Link)
        .setLabel("Vote on top.gg")
        .setURL(voteUrl(botId)),
    );
    await interaction.reply({
      embeds: [embed],
      components: [row],
      flags: MessageFlags.Ephemeral,
      allowedMentions: { parse: [] },
    });
  },
};

export default command;
