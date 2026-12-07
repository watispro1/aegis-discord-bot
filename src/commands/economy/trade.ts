import { plural } from "../../utils/format";
import { safeListener } from "../../utils/safeListener";
import {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, ComponentType, EmbedBuilder, InteractionContextType, MessageFlags, SlashCommandBuilder,
  type AutocompleteInteraction, type ChatInputCommandInteraction,
} from "discord.js";
import type { Command } from "../../types/discord";
import { economy } from "../../services/economyService";
import { economyGate, inventoryAutocomplete, NO_PINGS, shopItemAutocomplete } from "../../services/economyDiscord";
import { MAX_BALANCE, formatCoins, type ShopItem } from "../../services/economyLogic";
import { payAccountAgeRefusal, payTenureRefusal } from "../../services/economyRules";
import { executeTrade } from "../../services/economyTrade";
import { COLORS, footer } from "../../utils/embedStyle";
import { guardCollect } from "../../utils/collectorGuard";
import { STILL_RUNNING, waitText } from "./lib/ui";
import { markBeta } from "./lib/beta";

function formatSide(coins: number, item: ShopItem | null, format: (n: number) => string): string {
  const parts: string[] = [];
  if (coins > 0) parts.push(`**${format(coins)}**`);
  if (item) parts.push(`**1× ${item.name}**`);
  return parts.length ? parts.join(" + ") : "*Nothing*";
}

export const command: Command = {
  data: markBeta(new SlashCommandBuilder()
    .setName("trade")
    .setDescription("Propose an all-or-nothing swap of coins or items with another member. Both sides confirm.")
    .setContexts(InteractionContextType.Guild)
    .addUserOption(o => o.setName("user").setDescription("Member to trade with").setRequired(true))
    .addIntegerOption(o => o.setName("offer_coins").setDescription("Coins you offer").setMinValue(1).setMaxValue(MAX_BALANCE))
    .addStringOption(o => o.setName("offer_item").setDescription("Item from your inventory to offer").setMaxLength(100).setAutocomplete(true))
    .addIntegerOption(o => o.setName("request_coins").setDescription("Coins you ask for").setMinValue(1).setMaxValue(MAX_BALANCE))
    .addStringOption(o => o.setName("request_item").setDescription("Item from their inventory to ask for").setMaxLength(100).setAutocomplete(true))),
  category: "economy",
  guildOnly: true,
  cooldownMs: 5000,
  async execute(interaction: ChatInputCommandInteraction) {
    const cfg = await economyGate(interaction);
    if (!cfg) return;
    const guildId = interaction.guildId!;
    const target = interaction.options.getUser("user", true);
    if (target.id === interaction.user.id) return interaction.reply({ content: "❌ You can't trade with yourself.", flags: MessageFlags.Ephemeral });
    if (target.bot) return interaction.reply({ content: "🤖 Bots don't trade.", flags: MessageFlags.Ephemeral });

    const offerCoins = interaction.options.getInteger("offer_coins") ?? 0;
    const requestCoins = interaction.options.getInteger("request_coins") ?? 0;
    const offerItemId = interaction.options.getString("offer_item");
    const requestItemId = interaction.options.getString("request_item");

    if (offerCoins === 0 && requestCoins === 0 && !offerItemId && !requestItemId) {
      return interaction.reply({ content: "❌ Offer or request at least some coins or an item.", flags: MessageFlags.Ephemeral });
    }

    const member = await interaction.guild!.members.fetch(target.id).catch(() => null);
    if (!member) return interaction.reply({ content: "❌ They aren't in this server.", flags: MessageFlags.Ephemeral });

    if (offerCoins > 0) {
      const age = payAccountAgeRefusal(interaction.user.createdTimestamp, Date.now(), cfg.payMinAccountDays);
      if (age) return interaction.reply({ content: `❌ Your Discord account must be at least ${plural(cfg.payMinAccountDays, "day")} old to send coins (${waitText(age.readyAt)}).`, flags: MessageFlags.Ephemeral });
      const selfMember = await interaction.guild!.members.fetch(interaction.user.id).catch(() => null);
      const tenure = payTenureRefusal(selfMember?.joinedTimestamp ?? null, Date.now(), cfg.payMinMemberHours);
      if (tenure) return interaction.reply({ content: `❌ New members can send coins ${cfg.payMinMemberHours}h after joining (${waitText(tenure.readyAt)}).`, flags: MessageFlags.Ephemeral });
    }

    const [offerItem, requestItem] = await Promise.all([
      offerItemId ? economy().item(guildId, offerItemId) : Promise.resolve(null),
      requestItemId ? economy().item(guildId, requestItemId) : Promise.resolve(null),
    ]);
    if (offerItemId && !offerItem) return interaction.reply({ content: "❌ Offered item not found in the shop.", flags: MessageFlags.Ephemeral });
    if (requestItemId && !requestItem) return interaction.reply({ content: "❌ Requested item not found in the shop.", flags: MessageFlags.Ephemeral });

    const confirmed = new Set<string>();
    const fmt = (n: number) => formatCoins(cfg, n);
    const buildEmbed = (statusText: string, color: number = COLORS.brand) => new EmbedBuilder()
      .setColor(color)
      .setTitle("🤝 Trade Proposal")
      .setDescription(statusText)
      .addFields(
        { name: `${interaction.user.displayName} gives`, value: formatSide(offerCoins, offerItem, fmt), inline: true },
        { name: `${target.displayName} gives`, value: formatSide(requestCoins, requestItem, fmt), inline: true },
      )
      .setFooter(footer("All-or-nothing swap · Both members must confirm within 2 minutes"));

    const row = () => new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder().setCustomId("trade_accept").setLabel(`Confirm (${confirmed.size}/2)`).setStyle(ButtonStyle.Success).setEmoji("✅"),
      new ButtonBuilder().setCustomId("trade_decline").setLabel("Decline").setStyle(ButtonStyle.Danger).setEmoji("✖️"),
    );

    const resp = await interaction.reply({
      content: `${target}`,
      embeds: [buildEmbed(`${interaction.user} wants to trade with ${target}.`)],
      components: [row()],
      allowedMentions: { parse: [], users: [target.id] },
      withResponse: true,
    });
    const msg = resp?.resource?.message;
    if (!msg) return;

    const collector = msg.createMessageComponentCollector({
      componentType: ComponentType.Button,
      time: 120_000,
      filter: (i) => i.user.id === interaction.user.id || i.user.id === target.id,
    });

    collector.on("collect", (i) => void guardCollect("trade", i, async () => {
      if (i.customId === "trade_decline") {
        collector.stop("declined");
        await i.update({ embeds: [buildEmbed(`❌ Trade declined by ${i.user}.`, COLORS.danger)], components: [] });
        return;
      }
      confirmed.add(i.user.id);
      if (confirmed.size < 2) {
        await i.update({
          embeds: [buildEmbed(`⏳ ${i.user} confirmed. Waiting for the other member…`)],
          components: [row()],
        });
        return;
      }
      collector.stop("done");
      const res = await executeTrade(
        guildId,
        { userId: interaction.user.id, coins: offerCoins, item: offerItem },
        { userId: target.id, coins: requestCoins, item: requestItem },
      );
      if (!res.ok) {
        const reasonText = res.reason === "insufficient_coins" ? "One side no longer has enough coins."
          : res.reason === "insufficient_item" ? "One side no longer owns the required item."
          : res.reason === "cap" ? "One side's wallet would exceed the maximum."
          : res.reason === "busy" ? STILL_RUNNING
          : "Trade could not be completed.";
        await i.update({ embeds: [buildEmbed(`❌ Trade failed: ${reasonText}`, COLORS.danger)], components: [], allowedMentions: NO_PINGS });
        return;
      }
      await i.update({ embeds: [buildEmbed(`✅ Trade completed between ${interaction.user} and ${target}!`, COLORS.ok)], components: [], allowedMentions: NO_PINGS });
    }));

    collector.on("end", safeListener("trade collector end", async (_, reason) => {
      if (reason === "time") {
        await interaction.editReply({ embeds: [buildEmbed("⏰ Trade proposal expired.", COLORS.muted)], components: [] }).catch(() => null);
      }
    }));
  },
  async autocomplete(interaction: AutocompleteInteraction) {
    const focused = interaction.options.getFocused(true).name;
    if (focused === "offer_item") return inventoryAutocomplete(interaction);
    return shopItemAutocomplete(interaction);
  },
};

export default command;
