/**
 * /vote: the top.gg vote link, when the user can vote again, their vote
 * streak, reminder setting and voter perk. In a server whose economy (and vote
 * bonus) is on, an unclaimed bonus gets a "Claim here" button; the press is
 * handled by handleClaimPress in src/bot/interactions/topgg.ts. /vote
 * reminder:on|off turns the "you can vote again" DM on or off.
 *
 * Routing the press: topggRoutes (src/bot/interactions/topgg.ts) is not in the
 * persistent component router yet, because src/bot/interactions/index.ts is a
 * protected file whose change waits for the owner's approval. Until it is, the
 * /vote reply listens for its own button for CLAIM_COLLECT_MS (the pattern
 * other commands use). Once the router has the route, the listener is skipped,
 * so a press is never handled twice.
 */
import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ComponentType,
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
import { nextVoteAt, voteStore, votePerkConfig, voteUrl } from "../../services/topggVotes";
import {
  claimAvailability,
  claimButtonId,
  type ClaimAvailability,
  type PerkEconomy,
} from "../../services/topggClaim";
import { reminderDueAt, reminderStore } from "../../services/topggReminders";
import { voteStatusLines } from "../../services/topggVoteText";

/** The economy a claim pays into; tests replace it. */
function botEconomy(): PerkEconomy {
  return economy();
}
let perkEconomy: () => PerkEconomy = botEconomy;
export function votePerkEconomy(): PerkEconomy {
  return perkEconomy();
}
export function setVotePerkEconomy(next: (() => PerkEconomy) | null): void {
  perkEconomy = next ?? botEconomy;
}

/** The link button, and the claim button when the bonus can be claimed here. */
export function voteButtons(
  botId: string,
  userId: string,
  claimable: boolean,
): ActionRowBuilder<ButtonBuilder> {
  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setStyle(ButtonStyle.Link)
      .setLabel("Vote on top.gg")
      .setURL(voteUrl(botId)),
  );
  if (claimable)
    row.addComponents(
      new ButtonBuilder()
        .setStyle(ButtonStyle.Success)
        .setCustomId(claimButtonId(userId))
        .setLabel("Claim here")
        .setEmoji("🪙"),
    );
  return row;
}

/** How long a /vote reply listens for its own Claim here button (Discord keeps the reply editable for 15 minutes). */
export const CLAIM_COLLECT_MS = 10 * 60 * 1000;

/** Whether the persistent component router already routes the Claim here button. */
export function claimRoutedPersistently(userId: string): boolean {
  try {
    // Lazy: the router's module imports every route module, and this command is loaded first.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { componentRouter } =
      require("../../bot/interactions") as typeof import("../../bot/interactions");
    return Boolean(componentRouter.find(claimButtonId(userId)));
  } catch {
    return false;
  }
}

/** Listens on the /vote reply for its Claim here button until the claim is done or CLAIM_COLLECT_MS passes. */
async function collectClaim(
  interaction: ChatInputCommandInteraction,
  userId: string,
): Promise<void> {
  if (claimRoutedPersistently(userId)) return;
  const message = await interaction.fetchReply();
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { handleClaimPress } =
    require("../../bot/interactions/topgg") as typeof import("../../bot/interactions/topgg");
  const collector = message.createMessageComponentCollector({
    componentType: ComponentType.Button,
    filter: (i) => i.customId === claimButtonId(userId),
    time: CLAIM_COLLECT_MS,
  });
  collector.on("collect", (press) => {
    handleClaimPress(press).then(
      (status) => {
        // The same results after which handleClaimPress removes the button.
        if (status === "claimed" || status === "none" || status === "off") collector.stop("done");
      },
      (err: unknown) => logger.warn("/vote: Claim here press failed", err),
    );
  });
}

export function botIdOf(interaction: { client: { user?: { id: string } | null } }): string {
  return interaction.client.user?.id ?? process.env.DISCORD_APPLICATION_ID ?? "";
}

async function setReminder(interaction: ChatInputCommandInteraction, on: boolean): Promise<void> {
  const reminders = reminderStore();
  const userId = interaction.user.id;
  let content: string;
  try {
    if (on) {
      const record = await voteStore()
        .get(userId)
        .catch(() => null);
      const now = Date.now();
      const next = nextVoteAt(record, now);
      await reminders.enable(
        userId,
        next ? reminderDueAt(record!.lastVoteAt.getTime()) : null,
        new Date(now),
      );
      content =
        "🔔 Vote reminders are **on**. I'll DM you when you can vote for Thalor again" +
        (next
          ? ", next <t:" + Math.floor(next / 1000) + ":R>."
          : ": 12 hours after each vote. You can vote now.") +
        "\n-# Your DMs from this server need to be open. Turn reminders off with `/vote reminder:off`.";
    } else {
      const was = await reminders.disable(userId);
      content = was
        ? "🔕 Vote reminders are **off**. I won't DM you about voting."
        : "ℹ️ Vote reminders were already off.";
    }
  } catch (err) {
    logger.warn("/vote: could not change the reminder setting", err);
    content = "⚠️ I couldn't save that right now. Try again in a moment.";
  }
  await interaction.reply({
    content,
    flags: MessageFlags.Ephemeral,
    allowedMentions: { parse: [] },
  });
}

export const command: Command = {
  data: new SlashCommandBuilder()
    .setName("vote")
    .setDescription(
      "Vote for Thalor on top.gg, see your streak and when you can vote again, and claim your bonus.",
    )
    .addStringOption((o) =>
      o
        .setName("reminder")
        .setDescription("DM me when I can vote again (12 hours after each vote)")
        .addChoices({ name: "on", value: "on" }, { name: "off", value: "off" }),
    )
    .setContexts(InteractionContextType.Guild, InteractionContextType.BotDM),
  category: "general",
  async execute(interaction: ChatInputCommandInteraction) {
    const reminder = interaction.options?.getString("reminder") ?? null;
    if (reminder === "on" || reminder === "off") return setReminder(interaction, reminder === "on");

    const userId = interaction.user.id;
    const perk = votePerkConfig();
    const record = await voteStore()
      .get(userId)
      .catch((err: unknown) => {
        logger.warn("/vote: could not read the vote record", err);
        return null;
      });
    let availability: ClaimAvailability;
    try {
      availability = await claimAvailability(record, perk, perkEconomy(), interaction.guildId);
    } catch (err) {
      logger.warn("/vote: could not read the economy settings", err);
      availability = "none";
    }
    const reminderOn = Boolean(
      await reminderStore()
        .get(userId)
        .catch(() => null),
    );
    const embed = new EmbedBuilder()
      .setColor(COLORS.brand)
      .setTitle("🗳️ Vote for Thalor")
      .setDescription(
        voteStatusLines(record, perk, availability, reminderOn, Date.now()).join("\n"),
      )
      .setFooter(footer("Votes help more servers find Thalor"));
    await interaction.reply({
      embeds: [embed],
      components: [voteButtons(botIdOf(interaction), userId, availability === "claimable")],
      flags: MessageFlags.Ephemeral,
      allowedMentions: { parse: [] },
    });
    if (availability === "claimable" && typeof interaction.fetchReply === "function") {
      void collectClaim(interaction, userId).catch((err: unknown) =>
        logger.warn("/vote: could not listen for Claim here", err),
      );
    }
  },
};

export default command;
