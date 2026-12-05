import { safeListener } from "../../utils/safeListener";
import {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, ComponentType, EmbedBuilder, InteractionContextType, SlashCommandBuilder,
  type ChatInputCommandInteraction,
} from "discord.js";
import type { Command } from "../../types/discord";
import { economy } from "../../services/economyService";
import { economyGate, NO_PINGS } from "../../services/economyDiscord";
import { formatCoins } from "../../services/economyLogic";
import { claimCompletedQuests, evaluateQuests, utcDayStart } from "../../services/economyQuests";
import { premiumLimit } from "../../services/premium";
import { premiumUpsell } from "../../services/premiumLimits";
import { COLORS, footer } from "../../utils/embedStyle";
import { guardCollect } from "../../utils/collectorGuard";
import { markBeta } from "./lib/beta";
import { betaFooterNote } from "../../services/economyBeta";

export const command: Command = {
  data: markBeta(new SlashCommandBuilder()
    .setName("quests")
    .setDescription("Daily economy quests tracked from your server activity. Claim coins as you finish them.")
    .setContexts(InteractionContextType.Guild)),
  category: "economy",
  guildOnly: true,
  cooldownMs: 3000,
  async execute(interaction: ChatInputCommandInteraction) {
    const cfg = await economyGate(interaction);
    if (!cfg) return;
    const guildId = interaction.guildId!;
    const userId = interaction.user.id;
    const now = Date.now();
    const [limit, acct, txs] = await Promise.all([
      premiumLimit(guildId, "dailyQuests").catch(() => 3),
      economy().balance(guildId, userId),
      economy().store.recentTransactions(guildId, 250, userId, { since: utcDayStart(now) }),
    ]);

    const buildView = (statuses: ReturnType<typeof evaluateQuests>, note?: string) => {
      const claimable = statuses.filter(s => s.completed && !s.claimed);
      const lines = statuses.map(s => {
        const icon = s.claimed ? "✅" : s.completed ? "🎁" : "⬜";
        const status = s.claimed ? "Claimed" : s.completed ? `Ready! (+${formatCoins(cfg, s.quest.reward)})` : `${s.progress}/${s.quest.target} · +${formatCoins(cfg, s.quest.reward)}`;
        return `${icon} **${s.quest.title}** — ${s.quest.description}\n> ${status}`;
      });
      const upsell = premiumUpsell("dailyQuests", limit);
      const embed = new EmbedBuilder()
        .setColor(COLORS.brand)
        .setTitle("📜 Daily Quests")
        .setDescription((note ? `${note}\n\n` : "") + lines.join("\n\n"))
        .setFooter(footer(`Resets daily at 00:00 UTC · ${limit} quest${limit === 1 ? "" : "s"}/day${upsell}\n${betaFooterNote()}`));
      const row = claimable.length > 0
        ? [new ActionRowBuilder<ButtonBuilder>().addComponents(
            new ButtonBuilder()
              .setCustomId("quests_claim_all")
              .setLabel(`Claim ${claimable.length} reward${claimable.length === 1 ? "" : "s"}`)
              .setStyle(ButtonStyle.Success)
              .setEmoji("🎁"),
          )]
        : [];
      return { embed, row };
    };

    const statuses = evaluateQuests(acct, txs, limit, now);
    const view = buildView(statuses);
    const resp = await interaction.reply({ embeds: [view.embed], components: view.row, allowedMentions: NO_PINGS, withResponse: true });
    const msg = resp?.resource?.message;
    if (!msg || view.row.length === 0) return;

    const collector = msg.createMessageComponentCollector({
      componentType: ComponentType.Button,
      time: 120_000,
      filter: (i) => i.user.id === userId && i.customId === "quests_claim_all",
    });
    collector.on("collect", (i) => void guardCollect("quests", i, async () => {
      collector.stop("claimed");
      const res = await claimCompletedQuests(guildId, userId);
      if (!res.ok) {
        await i.update({ content: res.reason === "cap" ? "❌ Wallet at maximum capacity." : "ℹ️ No quests ready to claim.", components: [] });
        return;
      }
      const [freshAcct, freshTxs] = await Promise.all([
        economy().balance(guildId, userId),
        economy().store.recentTransactions(guildId, 250, userId, { since: utcDayStart(Date.now()) }),
      ]);
      const updated = buildView(
        evaluateQuests(freshAcct, freshTxs, limit, Date.now()),
        `🎉 Claimed **${formatCoins(cfg, res.totalReward)}** from ${res.claimed.length} quest${res.claimed.length === 1 ? "" : "s"}!`,
      );
      await i.update({ embeds: [updated.embed], components: [] });
    }));
    collector.on("end", safeListener("quests collector end", async (_, reason) => {
      if (reason === "time") await interaction.editReply({ components: [] }).catch(() => null);
    }));
  },
};

export default command;
