import { SlashCommandBuilder, EmbedBuilder, InteractionContextType, MessageFlags, type ChatInputCommandInteraction } from "discord.js";
import type { Command } from "../../types/discord";
import { HISTORY_BROWSE_MAX, economy } from "../../services/economyService";
import { economyGate, NO_PINGS } from "../../services/economyDiscord";
import { formatCoins, type EconomyConfig } from "../../services/economyLogic";
import { BADGES, earnedBadges, workLevel, workTitle } from "../../services/economyProgress";
import { activitySummary, badgesLeft, signed, xpToNextLevel, type ActivitySummary } from "../../services/economyProfile";
import { rankLine, streakLine } from "../../services/economyStatus";
import { betaFooterNote } from "../../services/economyBeta";
import { COLORS, footer } from "../../utils/embedStyle";
import { TX_NAMES } from "./transactions";
import { markBeta } from "./lib/beta";

const WEEK_MS = 7 * 86_400_000;

/** The "Last 7 days" field: earned, spent, net, top sources and the gambling record. */
export function weekField(cfg: EconomyConfig, s: ActivitySummary): string {
  if (!s.earned && !s.spent) return "No coins in or out this week.";
  const lines = [`Earned **${signed(s.earned)}** · Spent **${signed(-s.spent)}** · Net **${signed(s.net)}** ${cfg.currencyName}`];
  if (s.sources.length) lines.push(`Top: ${s.sources.map(x => `${TX_NAMES[x.type] ?? x.type} ${x.total.toLocaleString("en-US")}`).join(" · ")}`);
  if (s.gamble.bets) lines.push(`Gambling: ${s.gamble.bets} bet${s.gamble.bets === 1 ? "" : "s"}, ${signed(s.gamble.net)}`);
  return lines.join("\n");
}

export const command: Command = {
  data: markBeta(new SlashCommandBuilder()
    .setName("profile")
    .setDescription("An economy profile: net worth, rank, work level, streak, badges and your last 7 days.")
    .setContexts(InteractionContextType.Guild)
    .addUserOption(o => o.setName("user").setDescription("Whose profile to show (default: you)"))
    .addBooleanOption(o => o.setName("private").setDescription("Only you see the reply (default: no)"))),
  category: "economy",
  guildOnly: true,
  cooldownMs: 3000,
  async execute(interaction: ChatInputCommandInteraction) {
    const cfg = await economyGate(interaction);
    if (!cfg) return;
    const guildId = interaction.guildId!;
    const user = interaction.options.getUser("user") ?? interaction.user;
    if (user.bot) return interaction.reply({ content: "🤖 Bots don't have economy profiles.", flags: MessageFlags.Ephemeral });
    const self = user.id === interaction.user.id;
    const now = Date.now();
    const [acct, items, rank, week] = await Promise.all([
      economy().balance(guildId, user.id),
      economy().inventory(guildId, user.id),
      economy().rank(guildId, user.id).catch(() => null),
      // A member's history is theirs: others see the profile without the weekly breakdown, as with /transactions.
      self ? economy().browseHistory(guildId, user.id, { since: new Date(now - WEEK_MS) }).catch(() => []) : Promise.resolve([]),
    ]);
    const level = workLevel(acct.workXp);
    const stats = { total: acct.balance + acct.bank, bank: acct.bank, streak: acct.dailyStreak, workLevel: level, distinctItems: items.length };
    const earned = earnedBadges(stats);
    const next = badgesLeft(stats)[0];
    const toNext = xpToNextLevel(level, acct.workXp);
    const embed = new EmbedBuilder()
      .setColor(COLORS.brand)
      .setAuthor({ name: `${user.displayName ?? user.username} · economy profile`, iconURL: user.displayAvatarURL() })
      .addFields(
        { name: "Net worth", value: `${formatCoins(cfg, stats.total)}${rankLine(rank) ? `\n🏆 ${rankLine(rank)}` : ""}`, inline: true },
        { name: "Wallet / bank", value: `${formatCoins(cfg, acct.balance)}\n${formatCoins(cfg, acct.bank)}`, inline: true },
        { name: "Work", value: `Level ${level} · ${workTitle(level)}\n${toNext ? `${toNext.needed} XP to level ${toNext.next}` : "Top level"}`, inline: true },
        { name: "Daily streak", value: streakLine(acct.lastDaily, acct.dailyStreak, now, cfg), inline: false },
        { name: `Badges (${earned.length} of ${BADGES.length})`, value: [
          earned.length ? earned.map(b => `${b.emoji} ${b.name}`).join(" · ") : "None yet.",
          next ? `Next: ${next.emoji} ${next.name}: ${next.hint}` : "All badges earned.",
        ].join("\n"), inline: false },
        { name: "Items", value: items.length ? `${items.reduce((t, r) => t + r.quantity, 0)} owned (${items.length} different)` : "None. Browse `/shop view`.", inline: true },
      )
      .setFooter(footer(betaFooterNote()));
    if (self) {
      const capped = week.length >= HISTORY_BROWSE_MAX ? `\n-# From your latest ${HISTORY_BROWSE_MAX} entries.` : "";
      embed.addFields({ name: "Last 7 days", value: `${weekField(cfg, activitySummary(week))}${capped}`, inline: false });
    }
    const hidden = interaction.options.getBoolean("private") === true;
    await interaction.reply({ embeds: [embed], allowedMentions: NO_PINGS, ...(hidden ? { flags: MessageFlags.Ephemeral } : {}) });
  },
};

export default command;
