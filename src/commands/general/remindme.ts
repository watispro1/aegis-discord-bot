import { logger } from "../../utils/logger";
import {
  SlashCommandBuilder,
  ChatInputCommandInteraction,
  EmbedBuilder,
  MessageFlags,
} from "discord.js";
import { Command } from "../../types/discord";
import { getTasksForCreator, deleteTaskForCreator, updateTaskForCreator } from "../../services/scheduler";
import { planReminderEdit } from "../../services/reminderEdit";
import { scheduleTask, cancelTask } from "../../services/schedulerRunner";
import { encodePersonalReminder, decodePersonalReminder, type ReminderRepeat } from "../../services/timedActions";
import { parseWhen, formatDurationLong } from "../../utils/duration";
import { rankChoices } from "../../utils/autocomplete";
import { shortUntil } from "../../utils/idSuggestions";
import { plural } from "../../utils/format";
import { createPersonalReminder, MAX_PENDING_PER_USER, REMINDER_BOUNDS, REMINDER_DURATION_PRESETS, reminderListLine } from "../../services/personalReminders";
import { buildDurationSuggestions } from "../../utils/moderationPresets";
import { replyPagedList } from "../../utils/listPager";
import { COLORS, footer } from "../../utils/embedStyle";
import { truncate } from "../../utils/safeText";
import { requestConfirmation } from "../../utils/confirmation";
import { pushBackPlan, reminderControlRow, reminderJumpUrl, runReminderControls } from "./remindme/controls";

const SNOOZE_PRESETS = [
  { name: "15 minutes", value: "15m" },
  { name: "30 minutes", value: "30m" },
  { name: "1 hour", value: "1h" },
  { name: "3 hours", value: "3h" },
  { name: "1 day", value: "1d" },
] as const;

function reminderText(payload: string): string {
  return decodePersonalReminder(payload)?.text ?? "(unreadable reminder)";
}

function preview(text: string, max = 60): string {
  return text.length > max ? text.substring(0, max) + "…" : text;
}

export const command: Command = {
  data: new SlashCommandBuilder()
    .setName("remindme")
    .setDescription("Personal reminders Thalor DMs you, with snooze and a link back, even across restarts.")
    .addSubcommand(sub =>
      sub
        .setName("set")
        .setDescription("Set a personal reminder that Thalor will DM you after the specified time.")
        .addStringOption(opt =>
          opt.setName("reminder").setDescription("What should I remind you about?").setRequired(true).setMaxLength(512)
        )
        .addStringOption(opt =>
          opt.setName("duration").setMaxLength(100).setDescription("When: 30m, 2h, 1d 12h, tomorrow, 9am UTC, or a <t:…> timestamp").setRequired(true).setAutocomplete(true)
        )
        .addBooleanOption(opt =>
          opt.setName("channel_reminder").setDescription("Also ping you in this channel (default: DM only)").setRequired(false)
        )
        .addStringOption(opt =>
          opt
            .setName("repeat")
            .setDescription("Repeat the reminder after it fires (default: once)")
            .setRequired(false)
            .addChoices(
              { name: "Once", value: "none" },
              { name: "Daily", value: "daily" },
              { name: "Weekly", value: "weekly" },
            )
        )
    )
    .addSubcommand(sub =>
      sub
        .setName("edit")
        .setDescription("Change a pending reminder's text, time or repeat.")
        .addStringOption(opt =>
          opt.setName("id").setMaxLength(100).setDescription("Reminder ID (from /remindme list)").setRequired(true).setAutocomplete(true)
        )
        .addStringOption(opt =>
          opt.setName("reminder").setDescription("New text").setRequired(false).setMaxLength(512)
        )
        .addStringOption(opt =>
          opt.setName("duration").setMaxLength(100).setDescription("New time: a length from now (30m, 2h) or 9am UTC / <t:…>").setRequired(false).setAutocomplete(true)
        )
        .addStringOption(opt =>
          opt
            .setName("repeat")
            .setDescription("Repeat after it fires")
            .setRequired(false)
            .addChoices(
              { name: "Once", value: "none" },
              { name: "Daily", value: "daily" },
              { name: "Weekly", value: "weekly" },
            )
        )
    )
    .addSubcommand(sub =>
      sub.setName("list").setDescription("List your pending reminders.")
    )
    .addSubcommand(sub =>
      sub
        .setName("snooze")
        .setDescription("Push a pending reminder back (default: 1 hour).")
        .addStringOption(opt =>
          opt.setName("id").setMaxLength(100).setDescription("Reminder ID (from /remindme list)").setRequired(true).setAutocomplete(true)
        )
        .addStringOption(opt =>
          opt.setName("by").setMaxLength(64).setDescription("How much later (default 1h), e.g. 15m, 2h, 1d").setRequired(false).setAutocomplete(true)
        )
    )
    .addSubcommand(sub =>
      sub
        .setName("cancel")
        .setDescription("Cancel one of your pending reminders, or type all to cancel every one.")
        .addStringOption(opt =>
          opt.setName("id").setMaxLength(100).setDescription("Reminder ID (from /remindme list), or all").setRequired(true).setAutocomplete(true)
        )
    ),

  execute: async (interaction: ChatInputCommandInteraction) => {
    const sub = interaction.options.getSubcommand();

    // list
    if (sub === "list") {
      const reminders = await getTasksForCreator(interaction.user.id, "personal_reminder");
      if (reminders.length === 0) {
        return interaction.reply({ content: "You have no pending reminders.", flags: MessageFlags.Ephemeral });
      }

      await replyPagedList(interaction, {
        title: `📋 Your Reminders (${reminders.length}/${MAX_PENDING_PER_USER})`,
        color: COLORS.brand,
        lines: [...reminders].sort((a, b) => new Date(a.executeAt).getTime() - new Date(b.executeAt).getTime()).map(reminderListLine),
        perPage: 8,
        note: `${plural(reminders.length, "reminder")} · /remindme snooze pushes one back · /remindme edit changes it · /remindme cancel removes it`,
        ephemeral: true,
      });
      return;
    }

    // edit
    if (sub === "edit") {
      const id = interaction.options.getString("id", true).trim();
      const task = (await getTasksForCreator(interaction.user.id, "personal_reminder")).find(t => t.id === id);
      const current = task ? decodePersonalReminder(task.payload) : null;
      if (!task || !current) {
        return interaction.reply({ content: `❌ Reminder \`${id}\` not found. Use \`/remindme list\` to see your reminders.`, flags: MessageFlags.Ephemeral });
      }
      const durationRaw = interaction.options.getString("duration");
      const when = durationRaw === null ? null : parseWhen(durationRaw);
      if (when && !when.ok) return interaction.reply({ content: `❌ ${when.error}`, flags: MessageFlags.Ephemeral });
      const durationSec = when?.ok ? when.seconds : null;
      const repeatRaw = interaction.options.getString("repeat");
      const plan = planReminderEdit(current, {
        text: interaction.options.getString("reminder"),
        durationSec,
        repeat: repeatRaw === "none" || repeatRaw === "daily" || repeatRaw === "weekly" ? repeatRaw : null,
      });
      if (!plan.ok) return interaction.reply({ content: `❌ ${plan.error}`, flags: MessageFlags.Ephemeral });
      const updated = await updateTaskForCreator(interaction.user.id, "personal_reminder", id, {
        payload: encodePersonalReminder(plan.payload),
        ...(plan.executeAt ? { executeAt: plan.executeAt } : {}),
        ...(plan.intervalMs !== undefined ? { intervalMs: plan.intervalMs } : {}),
      });
      if (!updated) {
        return interaction.reply({ content: "❌ That reminder fired or was cancelled while you were editing it.", flags: MessageFlags.Ephemeral });
      }
      cancelTask(id);
      scheduleTask(interaction.client, updated);
      const ts = Math.floor(updated.executeAt.getTime() / 1000);
      return interaction.reply({
        content: `✅ Reminder \`${id}\` updated (${plan.changes.join(", ")}). It fires <t:${ts}:f> (<t:${ts}:R>)${plan.payload.repeat ? `, then ${plan.payload.repeat}` : ""}.\n*${preview(plan.payload.text)}*`,
        flags: MessageFlags.Ephemeral,
        allowedMentions: { parse: [] },
      });
    }

    // snooze
    if (sub === "snooze") {
      const id = interaction.options.getString("id", true).trim();
      const byRaw = interaction.options.getString("by")?.trim() || "1h";
      const by = parseWhen(byRaw);
      if (!by.ok || by.absolute) {
        return interaction.reply({ content: `❌ ${by.ok ? "Snooze takes a length such as `15m`, `2h` or `1d`. To pick a clock time, use `/remindme edit`." : by.error}`, flags: MessageFlags.Ephemeral });
      }
      const task = (await getTasksForCreator(interaction.user.id, "personal_reminder")).find(t => t.id === id);
      if (!task) {
        return interaction.reply({ content: `❌ Reminder \`${id}\` not found. Use \`/remindme list\` to see your reminders.`, flags: MessageFlags.Ephemeral });
      }
      const plan = pushBackPlan(new Date(task.executeAt).getTime(), Date.now(), by.seconds / 60);
      if (!plan.ok) return interaction.reply({ content: `❌ ${plan.error}`, flags: MessageFlags.Ephemeral });
      const updated = await updateTaskForCreator(interaction.user.id, "personal_reminder", id, { executeAt: plan.at });
      if (!updated) {
        return interaction.reply({ content: "❌ That reminder fired or was cancelled in the meantime.", flags: MessageFlags.Ephemeral });
      }
      cancelTask(id);
      scheduleTask(interaction.client, updated);
      const ts = Math.floor(updated.executeAt.getTime() / 1000);
      return interaction.reply({
        content: `💤 Snoozed by ${formatDurationLong(by.seconds)}. Reminder \`${id}\` now fires <t:${ts}:f> (<t:${ts}:R>).\n-# ${preview(reminderText(task.payload)).replace(/\n/g, " ")}`,
        flags: MessageFlags.Ephemeral,
        allowedMentions: { parse: [] },
      });
    }

    // cancel
    if (sub === "cancel") {
      const id = interaction.options.getString("id", true).trim();
      if (id.toLowerCase() === "all") {
        const all = await getTasksForCreator(interaction.user.id, "personal_reminder").catch(() => []);
        if (!all.length) return interaction.reply({ content: "You have no pending reminders.", flags: MessageFlags.Ephemeral });
        const answer = await requestConfirmation(interaction, { content: `Cancel all ${plural(all.length, "pending reminder")}? This can't be undone.`, confirmLabel: `Cancel ${plural(all.length, "reminder")}` });
        if (answer !== "confirmed") return;
        let removed = 0;
        for (const t of all) {
          if (t.id && await deleteTaskForCreator(interaction.user.id, "personal_reminder", t.id)) {
            cancelTask(t.id);
            removed++;
          }
        }
        await interaction.editReply({ content: `✅ Cancelled ${plural(removed, "reminder")}.`, components: [] });
        return;
      }
      // Read first so the confirmation can say which reminder went.
      const reminders = await getTasksForCreator(interaction.user.id, "personal_reminder").catch(() => []);
      const deleted = await deleteTaskForCreator(interaction.user.id, "personal_reminder", id);
      if (!deleted) {
        return interaction.reply({
          content: `❌ Reminder \`${id}\` not found. Use \`/remindme list\` to see your reminders.`,
          flags: MessageFlags.Ephemeral,
        });
      }
      cancelTask(id);
      const was = reminders.find(t => t.id === id);
      return interaction.reply({
        content: `✅ Reminder \`${id}\` cancelled.${was ? `\n-# ${preview(reminderText(was.payload)).replace(/\n/g, " ")}` : ""}`,
        flags: MessageFlags.Ephemeral,
        allowedMentions: { parse: [] },
      });
    }

    // set
    const text        = interaction.options.getString("reminder", true);
    const durationRaw = interaction.options.getString("duration", true);
    const inChannel   = interaction.options.getBoolean("channel_reminder") ?? false;
    const repeatRaw   = interaction.options.getString("repeat");
    const repeat: ReminderRepeat | undefined = repeatRaw === "daily" || repeatRaw === "weekly" ? repeatRaw : undefined;
    const when = parseWhen(durationRaw);
    if (!when.ok) return interaction.reply({ content: `❌ ${when.error}`, flags: MessageFlags.Ephemeral });
    const durationSec = when.seconds;
    // A link back to the conversation it was set in, shown as a button on the DM.
    const jumpUrl = reminderJumpUrl(interaction.guildId, interaction.channelId, interaction.channel?.lastMessageId);

    let result: Awaited<ReturnType<typeof createPersonalReminder>>;
    try {
      result = await createPersonalReminder(interaction.client, {
        userId: interaction.user.id,
        guildId: interaction.guildId,
        guildName: interaction.guild?.name ?? null,
        channelId: interaction.channelId,
        text,
        durationSec,
        inChannel,
        repeat,
        jumpUrl,
      });
    } catch (err) {
      logger.error(`Failed to save reminder for user ${interaction.user.id}`, err);
      return interaction.reply({ content: "❌ Couldn't save your reminder. Please try again in a moment.", flags: MessageFlags.Ephemeral });
    }
    if (!result.ok) return interaction.reply({ content: `❌ ${result.error}`, flags: MessageFlags.Ephemeral });

    const fireTs = Math.floor(result.fireAt.getTime() / 1000);
    const confirmEmbed = new EmbedBuilder()
      .setColor(COLORS.brand)
      .setTitle("⏰ Reminder Set!")
      .setDescription(`I'll remind you <t:${fireTs}:R> (at <t:${fireTs}:f>).`)
      .addFields(
        { name: "📝 Reminder", value: truncate(text, 1024), inline: false },
        { name: "⏳ Duration", value: formatDurationLong(durationSec), inline: true },
        { name: "🔔 Delivery",  value: inChannel ? "DM + Channel Ping" : "DM only", inline: true },
        { name: "🔁 Repeats",   value: repeat ? (repeat === "daily" ? "Daily" : "Weekly") : "Once", inline: true },
      )
      .setFooter(footer(`ID: ${result.task.id} · I'll DM you when the time comes, with snooze buttons.`))
      .setTimestamp();

    const response = await interaction.reply({
      embeds: [confirmEmbed],
      allowedMentions: { parse: [] },
      components: [reminderControlRow(result.task.id!, jumpUrl)],
      flags: MessageFlags.Ephemeral,
      withResponse: true,
    });
    const message = response?.resource?.message;
    if (message) runReminderControls(interaction, message, result.task.id!, result.fireAt, jumpUrl);
  },

  async autocomplete(interaction) {
    const focusedOpt = interaction.options.getFocused(true);
    const focused = focusedOpt.value.trim().toLowerCase();

    if (focusedOpt.name === "id") {
      const reminders = await getTasksForCreator(interaction.user.id, "personal_reminder").catch(() => []);
      const now = Date.now();
      const items = [...reminders]
        .sort((a, b) => new Date(a.executeAt).getTime() - new Date(b.executeAt).getTime())
        .map(t => {
          const payload = decodePersonalReminder(t.payload);
          const text = (payload?.text ?? "(unreadable reminder)").replace(/\s+/g, " ");
          return { name: `⏰ ${shortUntil(t.executeAt, now)}${payload?.repeat ? ` · 🔁 ${payload.repeat}` : ""} · ${text}`, value: t.id!, keywords: text };
        });
      const choices = rankChoices(items, focused);
      // /remindme cancel also takes "all" when there is more than one.
      if (interaction.options.getSubcommand(false) === "cancel" && reminders.length > 1 && (!focused || "all".startsWith(focused))) {
        choices.unshift({ name: `🗑️ All ${plural(reminders.length, "reminder")}`, value: "all" });
      }
      await interaction.respond(choices.slice(0, 25));
      return;
    }

    if (focusedOpt.name === "by") {
      await interaction.respond(buildDurationSuggestions(focusedOpt.value, SNOOZE_PRESETS, REMINDER_BOUNDS));
      return;
    }

    await interaction.respond(buildDurationSuggestions(focusedOpt.value, REMINDER_DURATION_PRESETS, REMINDER_BOUNDS, (raw) => parseWhen(raw)));
  },
};

export default command;
