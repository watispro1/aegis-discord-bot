/**
 * Snooze buttons on delivered /remindme DMs.
 *
 * customId (unchanged): remindsnooze_<userId>_<minutes>
 */
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, MessageFlags, type ButtonInteraction } from "discord.js";
import type { ComponentRoute } from "./router";
import { encodePersonalReminder, parseReminderSnoozeCustomId } from "../../services/timedActions";
import { createTask, getTasksForCreator } from "../../services/scheduler";
import { scheduleTask } from "../../services/schedulerRunner";

/** Pending reminders a single user may hold (matches /remindme). */
const MAX_PENDING_REMINDERS_PER_USER = 25;

const DISCORD_JUMP_URL = /^https:\/\/(?:(?:ptb|canary)\.)?discord\.com\/channels\/(?:\d+|@me)\/\d+(?:\/\d+)?$/;

/** Extracts the Discord jump URL from a delivered reminder's Link button, if present. Pure. */
export function extractJumpUrl(components: ReadonlyArray<{ components?: ReadonlyArray<{ url?: string | null }> }> | undefined): string | undefined {
  for (const row of components ?? []) {
    for (const c of row.components ?? []) {
      if (typeof c.url === "string" && DISCORD_JUMP_URL.test(c.url)) return c.url;
    }
  }
  return undefined;
}

/**
 * Delivered reminders being snoozed right now. A quick double press used to
 * create two reminders, because the buttons are only removed after the first
 * snooze is saved.
 */
export const snoozingMessages = new Set<string>();

/**
 * How long a snoozed message stays locked after its snooze is saved. The
 * buttons are removed then, but a second press already in flight (or one on a
 * client that has not redrawn yet) would otherwise make a second reminder.
 */
export const SNOOZE_LOCK_HOLD_MS = 60_000;

export const reminderRoutes: ComponentRoute[] = [
  {
    name: "reminder-snooze",
    match: /^remindsnooze_/,
    async handle(interaction) {
      if (!interaction.isButton()) return;
      const parsed = parseReminderSnoozeCustomId(interaction.customId);
      if (!parsed || parsed.userId !== interaction.user.id) {
        await interaction.reply({ content: "❌ This reminder is not yours to snooze.", flags: MessageFlags.Ephemeral });
        return;
      }

      const embed = interaction.message.embeds[0];
      const text = embed?.fields.find(f => f.name === "📝 Reminder")?.value?.trim();
      const sourceName = embed?.fields.find(f => f.name === "📌 From")?.value ?? "Direct Message";
      const jumpUrl = extractJumpUrl(interaction.message.components as unknown as ReadonlyArray<{ components?: ReadonlyArray<{ url?: string | null }> }>);
      if (!text) {
        await interaction.reply({ content: "❌ I couldn't read this reminder to snooze it. Set a new one with `/remindme set`.", flags: MessageFlags.Ephemeral });
        return;
      }

      const lockKey = interaction.message.id;
      if (snoozingMessages.has(lockKey)) {
        await interaction.reply({ content: "💤 Already snoozing this reminder.", flags: MessageFlags.Ephemeral }).catch(() => null);
        return;
      }
      snoozingMessages.add(lockKey);
      let saved = false;
      try {
        // Acknowledge first: the pending-count read and the save can take longer than
        // Discord's 3 seconds, and a press that showed "This interaction failed" while
        // the reminder was still saved invited a second press (and a second reminder).
        await interaction.deferUpdate();
        saved = await snooze(interaction, parsed.minutes, text, sourceName, jumpUrl);
      } finally {
        if (saved) setTimeout(() => snoozingMessages.delete(lockKey), SNOOZE_LOCK_HOLD_MS).unref?.();
        else snoozingMessages.delete(lockKey);
      }
    },
  },
];

/** Saves the snooze after the press was acknowledged; true once the new reminder exists. */
async function snooze(interaction: ButtonInteraction, minutes: number, text: string, sourceName: string, jumpUrl?: string): Promise<boolean> {
      const pending = await getTasksForCreator(interaction.user.id, "personal_reminder");
      if (pending.length >= MAX_PENDING_REMINDERS_PER_USER) {
        await interaction.followUp({
          content: `❌ You already have ${pending.length} pending reminders. Cancel one with \`/remindme cancel\` first.`,
          flags: interaction.guildId ? MessageFlags.Ephemeral : undefined,
        }).catch(() => null);
        return false;
      }

      const fireAt = new Date(Date.now() + minutes * 60_000);
      const task = await createTask(
        interaction.guildId ?? "dm",
        interaction.channelId,
        interaction.user.id,
        "personal_reminder",
        encodePersonalReminder({ text, inChannel: false, sourceName, setAt: Date.now(), jumpUrl }),
        fireAt,
      );
      scheduleTask(interaction.client, task);

      // Snooze once per delivered reminder: drop the snooze buttons, keep the jump link if it had one.
      const kept = jumpUrl
        ? [new ActionRowBuilder<ButtonBuilder>().addComponents(
            new ButtonBuilder().setLabel("Jump to where you set it").setStyle(ButtonStyle.Link).setURL(jumpUrl),
          )]
        : [];
      await interaction.editReply({ components: kept }).catch(() => null);
      const ts = Math.floor(fireAt.getTime() / 1000);
      await interaction.followUp({
        content: `💤 Snoozed. I'll remind you again <t:${ts}:R>.`,
        flags: interaction.guildId ? MessageFlags.Ephemeral : undefined,
      }).catch(() => null);
      return true;
}
