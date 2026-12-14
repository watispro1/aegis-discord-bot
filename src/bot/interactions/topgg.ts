/**
 * The "Claim here" button on /vote.
 *
 * customId: topggclaim_<userId>. Everything the press needs is in the ID and
 * the database, so a button from before a restart still works. Only the user
 * it names may press it; the claim itself is atomic (see topggClaim.ts).
 */
import { MessageFlags, type ActionRowBuilder, type ButtonBuilder } from "discord.js";
import type { ComponentRoute } from "./router";
import { logger } from "../../utils/logger";
import { voteStore, votePerkConfig } from "../../services/topggVotes";
import {
  CLAIM_BUTTON_PATTERN,
  claimButtonOwner,
  claimResultMessage,
  claimVotePerk,
  type ClaimResult,
} from "../../services/topggClaim";
import { botIdOf, voteButtons, votePerkEconomy } from "../../commands/general/vote";

type Ephemeral = { content: string; flags: MessageFlags.Ephemeral; allowedMentions: { parse: [] } };

/** The parts of a ButtonInteraction the press uses (tests pass a stand-in). */
export interface ClaimPress {
  customId: string;
  user: { id: string };
  guildId: string | null;
  client: { user?: { id: string } | null };
  reply(options: Ephemeral): Promise<unknown>;
  update(options: { components: ActionRowBuilder<ButtonBuilder>[] }): Promise<unknown>;
  followUp(options: Ephemeral): Promise<unknown>;
}

const ephemeral = (content: string): Ephemeral => ({
  content,
  flags: MessageFlags.Ephemeral,
  allowedMentions: { parse: [] },
});

/** Results after which the button has nothing left to do and is removed. */
const DONE: ReadonlySet<ClaimResult["status"]> = new Set(["claimed", "none", "off"]);

export async function handleClaimPress(
  i: ClaimPress,
): Promise<ClaimResult["status"] | "not_yours"> {
  const owner = claimButtonOwner(i.customId);
  if (!owner || owner !== i.user.id) {
    await i.reply(ephemeral("❌ This button isn't yours. Run `/vote` to see your own vote bonus."));
    return "not_yours";
  }
  let result: ClaimResult;
  try {
    result = await claimVotePerk(
      voteStore(),
      votePerkEconomy(),
      votePerkConfig(),
      owner,
      i.guildId,
    );
  } catch (err) {
    logger.warn("/vote: bonus claim failed", err);
    result = { status: "failed" };
  }
  if (DONE.has(result.status)) {
    // Drop the claim button, keep the vote link; then say what happened.
    await i.update({ components: [voteButtons(botIdOf(i), owner, false)] });
    await i.followUp(ephemeral(claimResultMessage(result)));
  } else {
    await i.reply(ephemeral(claimResultMessage(result)));
  }
  return result.status;
}

export const topggRoutes: ComponentRoute[] = [
  {
    name: "topgg-claim",
    match: CLAIM_BUTTON_PATTERN,
    async handle(interaction) {
      if (!interaction.isButton()) return;
      await handleClaimPress(interaction as unknown as ClaimPress);
    },
  },
];
