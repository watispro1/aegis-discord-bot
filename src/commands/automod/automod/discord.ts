/**
 * /automod discord setup|status|sync|remove: Discord-native AutoMod rules that
 * Thalor creates and keeps in sync with its own automod settings. They run
 * inside Discord, so they keep working while Thalor is offline.
 *
 * The /automod command already requires Manage Server from the member; Thalor
 * itself needs Manage Server too (Discord's Auto Moderation API). The invite
 * asks for it since 3.16.0; servers that added Thalor earlier may not have it,
 * so each subcommand says how to grant it.
 */
import { plural } from "../../../utils/format";
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, ComponentType, EmbedBuilder, MessageFlags, type ChatInputCommandInteraction, type Message } from "discord.js";
import { requestConfirmation } from "../../../utils/confirmation";
import { runNativeForGuild, type NativeOutcome, type NativeSource } from "../../../services/discordAutomod/service";
import { botCanManageGuild, discordRulesApi, MANAGE_SERVER_HELP } from "../../../services/discordAutomod/discordApi";
import { ownedRuleLines } from "../../../services/discordAutomod/status";
import { mongoNativeStore } from "../../../services/discordAutomod/store";
import { RuleApiError, type SyncResult } from "../../../services/discordAutomod/sync";
import { dashboardRow } from "../../config/kit/setupKit";

const PAGE = "settings/automod" as const;
const OFFLINE_NOTE = "These rules run inside Discord, so they keep working even when Thalor is offline.";

/** The reply text for a finished run. Pure. */
export function outcomeText(outcome: NativeOutcome, verb: string): string {
  if (!outcome.result) return `❌ ${outcome.message ?? "Nothing was changed."}`;
  const r: SyncResult = outcome.result;
  const total = Object.keys(r.ruleIds).length;
  const head = outcome.ok
    ? `✅ Discord AutoMod ${verb}. Thalor now has **${total}** rule${total === 1 ? "" : "s"} here.`
    : `⚠️ Discord AutoMod ${verb} only in part: ${outcome.message ?? "Discord stopped the run."}`;
  const counts = `Created ${r.created} · updated ${r.updated} · removed ${r.deleted} · unchanged ${r.unchanged}`;
  const notes = r.notes.slice(0, 6).map(n => `• ${n}`);
  return [head, counts, ...notes].join("\n").slice(0, 1900);
}

function actor(interaction: ChatInputCommandInteraction) {
  return { id: interaction.user.id, name: interaction.user.username };
}

async function status(interaction: ChatInputCommandInteraction): Promise<void> {
  const guild = interaction.guild!;
  if (!botCanManageGuild(guild)) {
    await interaction.editReply({ content: `ℹ️ ${MANAGE_SERVER_HELP}`, components: [dashboardRow(guild.id, PAGE)] });
    return;
  }
  const state = await mongoNativeStore.get(guild.id);
  try {
    const { lines, others } = await ownedRuleLines(discordRulesApi(interaction.client, guild.id), interaction.client.user.id, state.ruleIds);
    const embed = new EmbedBuilder()
      .setColor(0x5865F2)
      .setTitle(`🛡️ Discord AutoMod rules made by Thalor (${lines.length})`)
      .setDescription((lines.length ? lines.join("\n") : "None yet. Run `/automod discord setup` to create the recommended set.").slice(0, 4000))
      .setFooter({ text: `${OFFLINE_NOTE}${others ? ` ${plural(others, "other rule")} here were made by people or other apps; Thalor leaves them alone.` : ""}`.slice(0, 2048) });
    if (state.lastSyncAt) embed.addFields({ name: "Last change", value: `<t:${Math.floor(state.lastSyncAt.getTime() / 1000)}:R>${state.lastError ? ` · ${state.lastError.slice(0, 200)}` : ""}` });
    await interaction.editReply({ embeds: [embed], components: [dashboardRow(guild.id, PAGE)], allowedMentions: { parse: [] } });
  } catch (err) {
    const message = err instanceof RuleApiError ? err.message : "Couldn't read the rules from Discord just now. Try again in a minute.";
    await interaction.editReply({ content: `❌ ${message}`, components: [] });
  }
}

export async function handleDiscordAutomod(interaction: ChatInputCommandInteraction, sub: string): Promise<void> {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const guild = interaction.guild;
  if (!guild) return;
  if (sub === "status") return status(interaction);

  if (sub === "remove") {
    const answer = await requestConfirmation(interaction, {
      content: "⚠️ Delete every Discord AutoMod rule Thalor made in this server? Rules made by people or other apps stay. Thalor's own automod keeps running.",
      confirmLabel: "Remove Thalor's rules",
    });
    if (answer !== "confirmed") return;
  }

  const outcome = await runNativeForGuild(interaction.client, guild, {
    op: sub === "setup" ? "setup" : sub === "remove" ? "remove" : "sync",
    actor: actor(interaction),
    source: "command",
    ...(sub === "setup" ? {
      kinds: { profile: interaction.options.getBoolean("member_names") === true },
      customMessage: interaction.options.getString("message"),
    } : {}),
  });
  const verb = sub === "setup" ? "set up" : sub === "remove" ? "rules removed" : "synced";
  const tail = sub === "remove" || !outcome.result ? "" : `\n${OFFLINE_NOTE}`;
  await interaction.editReply({ content: `${outcomeText(outcome, verb)}${tail}`, components: [dashboardRow(guild.id, PAGE)], allowedMentions: { parse: [] } });
}

const OFFER_ID = "native_automod_offer";

/** The opt-in button shown after a preset is applied. */
export function nativeOfferRow(): ActionRowBuilder<ButtonBuilder> {
  return new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId(OFFER_ID).setStyle(ButtonStyle.Primary).setLabel("Also add Discord AutoMod rules").setEmoji("🛡️"),
  );
}

/**
 * Wait for the invoker to press the opt-in button on `message`, then set up
 * the native rules and answer privately. Nothing happens if they don't.
 */
export async function awaitNativeOffer(interaction: ChatInputCommandInteraction, message: Message, source: NativeSource, keepRows: ActionRowBuilder<ButtonBuilder>[]): Promise<void> {
  const click = await message.awaitMessageComponent({
    componentType: ComponentType.Button,
    time: 120_000,
    filter: i => i.customId === OFFER_ID && i.user.id === interaction.user.id,
  }).catch(() => null);
  await interaction.editReply({ components: keepRows }).catch(() => null);
  if (!click || !interaction.guild) return;
  // The preset is already saved; a lost button press must not read as a failed preset.
  const deferred = await click.deferReply({ flags: MessageFlags.Ephemeral }).then(() => true, () => false);
  if (!deferred) return;
  const outcome = await runNativeForGuild(interaction.client, interaction.guild, { op: "setup", actor: actor(interaction), source });
  await click.editReply({ content: `${outcomeText(outcome, "set up")}${outcome.result ? `\n${OFFLINE_NOTE}` : ""}`, allowedMentions: { parse: [] } }).catch(() => null);
}
