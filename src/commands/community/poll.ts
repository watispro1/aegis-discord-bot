import { markMessageDeletedByBot } from "../../services/deletedMessages";
import {
  SlashCommandBuilder,
  ChatInputCommandInteraction,
  PermissionFlagsBits,
  MessageFlags,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  type AutocompleteInteraction,
} from "discord.js";
import { Command } from "../../types/discord";
import { isSendableChannel } from "../../utils/channels";
import { registerPoll, renderPollComponents, renderPollEmbed } from "../../services/polls";
import { logger } from "../../utils/logger";
import { checkLink } from "../shared/inputChecks";
import { formatDurationLong, parseFriendlyDuration } from "../../utils/duration";
import { buildDurationSuggestions } from "../../utils/moderationPresets";

const POLL_DURATION_PRESETS = [
  { name: "15 minutes", value: "15m" },
  { name: "1 hour", value: "1h" },
  { name: "6 hours", value: "6h" },
  { name: "1 day", value: "1d" },
  { name: "7 days", value: "7d" },
] as const;

export const POLL_CUSTOM_MIN_SECONDS = 60;
export const POLL_CUSTOM_MAX_SECONDS = 30 * 86_400;

/**
 * How long the poll runs, in seconds (0 = until ended by hand). A custom
 * length ("90m", "2d 12h") wins over the preset; the preset defaults to 1 hour.
 */
export function pollDuration(preset: string | null, custom: string | null): { ok: true; seconds: number } | { ok: false; error: string } {
  const typed = custom?.trim();
  if (typed) {
    const seconds = parseFriendlyDuration(typed);
    if (seconds === null) return { ok: false, error: `\`${typed.slice(0, 40)}\` isn't a length I understand. Try 90m, 6h or 2d 12h.` };
    if (seconds < POLL_CUSTOM_MIN_SECONDS || seconds > POLL_CUSTOM_MAX_SECONDS) {
      return { ok: false, error: `A poll can run from 1 minute to 30 days; ${formatDurationLong(seconds)} is outside that.` };
    }
    return { ok: true, seconds };
  }
  const n = Number.parseInt(preset ?? "3600", 10);
  return { ok: true, seconds: Number.isSafeInteger(n) && n >= 0 ? n : 3600 };
}

/** Options as typed (option1…option10) → the poll's options, or why they can't make a poll. Pure. */
export function pollOptionsProblem(raw: ReadonlyArray<string | null | undefined>): { ok: true; options: string[] } | { ok: false; error: string } {
  const options = raw.map(o => (o ?? "").trim()).filter(Boolean);
  if (options.length < 2) return { ok: false, error: "A poll needs at least two options with some text in them." };
  const seen = new Set<string>();
  for (const o of options) {
    const key = o.toLowerCase();
    if (seen.has(key)) return { ok: false, error: `Poll options must be distinct: \`${o.slice(0, 80)}\` is listed twice.` };
    seen.add(key);
  }
  return { ok: true, options };
}

export const command: Command = {
  data: new SlashCommandBuilder()
    .setName("poll")
    .setDescription("Post a poll with 2–10 options and live results; timed polls close on their own and post results.")
    .addStringOption(opt =>
      opt.setName("question").setDescription("The poll question").setRequired(true).setMaxLength(300)
    )
    .addStringOption(opt => opt.setName("option1").setDescription("Option 1").setRequired(true).setMaxLength(80))
    .addStringOption(opt => opt.setName("option2").setDescription("Option 2").setRequired(true).setMaxLength(80))
    .addStringOption(opt =>
      opt
        .setName("duration")
        .setDescription("Poll duration")
        .setRequired(false)
        .addChoices(
          { name: "10 Minutes",       value: "600" },
          { name: "30 Minutes",       value: "1800" },
          { name: "1 Hour",           value: "3600" },
          { name: "4 Hours",          value: "14400" },
          { name: "8 Hours",          value: "28800" },
          { name: "24 Hours (1 Day)", value: "86400" },
          { name: "3 Days",           value: "259200" },
          { name: "7 Days (1 Week)",  value: "604800" },
          { name: "No Limit",         value: "0" },
        )
    )
    .addStringOption(opt => opt.setName("option3").setDescription("Option 3").setRequired(false).setMaxLength(80))
    .addStringOption(opt => opt.setName("option4").setDescription("Option 4").setRequired(false).setMaxLength(80))
    .addStringOption(opt => opt.setName("option5").setDescription("Option 5").setRequired(false).setMaxLength(80))
    .addStringOption(opt => opt.setName("option6").setDescription("Option 6").setRequired(false).setMaxLength(80))
    .addStringOption(opt => opt.setName("option7").setDescription("Option 7").setRequired(false).setMaxLength(80))
    .addStringOption(opt => opt.setName("option8").setDescription("Option 8").setRequired(false).setMaxLength(80))
    .addStringOption(opt => opt.setName("option9").setDescription("Option 9").setRequired(false).setMaxLength(80))
    .addStringOption(opt => opt.setName("option10").setDescription("Option 10").setRequired(false).setMaxLength(80))
    .addBooleanOption(opt =>
      opt.setName("anonymous").setDescription("Hide who voted for what, including in the results (default: false)").setRequired(false)
    )
    .addBooleanOption(opt =>
      opt.setName("multiselect").setDescription("Allow users to vote for multiple options (default: false)").setRequired(false)
    )
    .addStringOption(opt =>
      opt.setName("image_url").setDescription("Optional image link (https://…) shown on the poll").setMaxLength(512).setRequired(false)
    )
    .addStringOption(opt =>
      opt.setName("custom_duration").setDescription("Any length instead of a preset, e.g. 90m or 2d 12h (1 minute to 30 days)").setMaxLength(64).setRequired(false).setAutocomplete(true)
    ),

  guildOnly: true,
  botPermissions: [PermissionFlagsBits.SendMessages, PermissionFlagsBits.EmbedLinks],

  async autocomplete(interaction: AutocompleteInteraction) {
    const focused = interaction.options.getFocused(true);
    if (focused.name !== "custom_duration") { await interaction.respond([]); return; }
    await interaction.respond(buildDurationSuggestions(String(focused.value ?? ""), POLL_DURATION_PRESETS, { minSeconds: POLL_CUSTOM_MIN_SECONDS, maxSeconds: POLL_CUSTOM_MAX_SECONDS }));
  },

  execute: async (interaction: ChatInputCommandInteraction) => {
    const question    = interaction.options.getString("question", true).trim();
    const length = pollDuration(interaction.options.getString("duration"), interaction.options.getString("custom_duration"));
    if (!length.ok) return interaction.reply({ content: `❌ ${length.error}`, flags: MessageFlags.Ephemeral });
    const durationSec = length.seconds;
    const multiselect = interaction.options.getBoolean("multiselect") ?? false;
    const anonymous   = interaction.options.getBoolean("anonymous") ?? false;
    if (!question) {
      return interaction.reply({ content: "❌ The poll question can't be empty.", flags: MessageFlags.Ephemeral });
    }
    // Options that are only spaces used to slip through, leaving a one-option poll.
    const picked = pollOptionsProblem(Array.from({ length: 10 }, (_, i) => interaction.options.getString(`option${i + 1}`)));
    if (!picked.ok) return interaction.reply({ content: `❌ ${picked.error}`, flags: MessageFlags.Ephemeral });
    const options = picked.options;
    const image = checkLink(interaction.options.getString("image_url"), "image link");
    if (!image.ok) return interaction.reply({ content: `❌ ${image.error}`, flags: MessageFlags.Ephemeral });
    const imageUrl = image.value;

    const channel = interaction.channel;
    if (!channel || !isSendableChannel(channel)) {
      return interaction.reply({ content: "❌ I can't post a poll in this channel.", flags: MessageFlags.Ephemeral });
    }

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    // Fixed once at creation, so the published deadline never drifts.
    const endsAt = durationSec > 0 ? new Date(Date.now() + durationSec * 1000) : null;
    const draft = {
      guildId: interaction.guildId!,
      creatorId: interaction.user.id,
      creatorTag: interaction.user.tag,
      question,
      options,
      multiselect,
      anonymous,
      imageUrl,
      endsAt,
      votes: {},
      ended: false,
    };

    let message: Awaited<ReturnType<typeof channel.send>> | null = null;
    try {
      message = await channel.send({
        embeds: [renderPollEmbed(draft)],
        components: renderPollComponents(options.length, options),
      });
      await registerPoll(interaction.client, { ...draft, channelId: message.channelId, messageId: message.id });
      await interaction.editReply({
        content: endsAt
          ? `✅ Poll posted. It closes <t:${Math.floor(endsAt.getTime() / 1000)}:R> and the results will be posted automatically.`
          : "✅ Poll posted. Press **End Poll** when you want to close it and post the results.",
        components: [new ActionRowBuilder<ButtonBuilder>().addComponents(
          new ButtonBuilder().setLabel("Jump to poll").setStyle(ButtonStyle.Link).setURL(message.url).setEmoji("🔗"),
        )],
      });
    } catch (err) {
      logger.error(`Failed to create poll in guild ${interaction.guildId}`, err);
      // Don't leave a poll with dead buttons behind if it couldn't be saved.
      if (message) markMessageDeletedByBot(message.id);
      await message?.delete().catch(() => null);
      await interaction.editReply("❌ Failed to post the poll. Check that I can send messages and embeds here.");
    }
  },
};

export default command;
