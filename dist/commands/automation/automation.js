"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.command = exports.MIN_REPEAT_MS = void 0;
exports.parseDelay = parseDelay;
exports.taskLine = taskLine;
const scheduledPayload_1 = require("../../services/scheduledPayload");
const moduleSwitches_1 = require("../../services/moduleSwitches");
const logger_1 = require("../../utils/logger");
const discord_js_1 = require("discord.js");
const idSuggestions_1 = require("../../utils/idSuggestions");
const scheduler_1 = require("../../services/scheduler");
const schedulerRunner_1 = require("../../services/schedulerRunner");
const duration_1 = require("../../utils/duration");
const channelAccess_1 = require("../../utils/channelAccess");
const confirmation_1 = require("../../utils/confirmation");
const listPager_1 = require("../../utils/listPager");
const setupKit_1 = require("../config/kit/setupKit");
const MAX_DELAY_MS = 28 * 24 * 60 * 60 * 1000;
/** A repeating message more often than this would just be spam. */
exports.MIN_REPEAT_MS = 60_000;
/**
 * "10m", "2h", "1d", and compound or spelled-out forms like "1h30m" or
 * "2 days", from 1 second up to 28 days. Returns milliseconds or null. Pure.
 */
function parseDelay(input) {
    const seconds = (0, duration_1.parseFriendlyDuration)(input);
    if (seconds === null)
        return null;
    const ms = seconds * 1000;
    return Number.isSafeInteger(ms) && ms > 0 && ms <= MAX_DELAY_MS ? ms : null;
}
/** One line per task for /automation list. Pure. */
function taskLine(t, active, showCreator) {
    const icon = t.type === "reminder" ? "⏰" : t.intervalMs ? "🔁" : "📅";
    const when = `<t:${Math.floor(new Date(t.executeAt).getTime() / 1000)}:R>`;
    const every = t.intervalMs ? ` · every ${(0, duration_1.formatDurationLong)(Math.round(t.intervalMs / 1000))}` : "";
    const where = t.type !== "reminder" && t.channelId ? ` · <#${t.channelId}>` : "";
    const who = showCreator && t.creatorId ? ` · by <@${t.creatorId}>` : "";
    const text = (0, scheduledPayload_1.scheduledPayloadPreview)(t.payload).replace(/\s+/g, " ");
    const preview = text.length > 60 ? `${text.slice(0, 60)}…` : text;
    return `${icon} **\`${t.id}\`** — ${when}${every}${where}${who}${active ? "" : " *(queued — pending timer restore)*"}\n*${preview}*`;
}
const DURATION_HELP = "Use a duration from 1 second to 28 days, such as `10m`, `2h`, `1h30m` or `1d`.";
exports.command = {
    data: new discord_js_1.SlashCommandBuilder()
        .setName("automation")
        .setDescription("Reminders and scheduled or repeating channel messages.")
        .addSubcommand(sub => sub
        .setName("remind")
        .setDescription("Get a reminder in this channel after a delay.")
        .addStringOption(opt => opt.setName("in").setDescription("When, e.g. 10m, 2h, 1h30m or 1d (up to 28 days)").setRequired(true).setMaxLength(64))
        .addStringOption(opt => opt.setName("message").setDescription("What to remind you about").setRequired(true).setMaxLength(1000)))
        .addSubcommand(sub => sub
        .setName("message")
        .setDescription("Post a message in a channel later (Manage Server).")
        .addStringOption(opt => opt.setName("in").setDescription("Delay up to 28 days, e.g. 10m, 2h, 1h30m, 1d").setRequired(true).setMaxLength(64))
        .addChannelOption(opt => opt.setName("channel").setDescription("Text channel that will receive the message").addChannelTypes(discord_js_1.ChannelType.GuildText).setRequired(true))
        .addStringOption(opt => opt.setName("message").setDescription("Message to post").setRequired(true).setMaxLength(1000)))
        .addSubcommand(sub => sub
        .setName("list")
        .setDescription("List active reminders and scheduled messages (only you see it).")
        .addBooleanOption(opt => opt.setName("all").setDescription("Show every task in the server, not just yours (Manage Server)").setRequired(false)))
        .addSubcommand(sub => sub
        .setName("cancel")
        .setDescription("Cancel a reminder or scheduled message.")
        .addStringOption(opt => opt.setName("id").setMaxLength(100).setDescription("Task ID; start typing to pick one of your tasks").setRequired(true).setAutocomplete(true)))
        .addSubcommand(sub => sub
        .setName("repeat")
        .setDescription("Post a message in a channel over and over (Manage Server).")
        .addStringOption(opt => opt.setName("interval").setDescription("How often, 1 minute to 28 days, e.g. 30m, 6h, 1d").setRequired(true).setMaxLength(64))
        .addChannelOption(opt => opt.setName("channel").setDescription("Text channel that will receive the message").addChannelTypes(discord_js_1.ChannelType.GuildText).setRequired(true))
        .addStringOption(opt => opt.setName("message").setDescription("Message to post").setRequired(true).setMaxLength(1000))),
    guildOnly: true,
    /** Suggests tasks the member may cancel: their own, or all of the server's with Manage Server. */
    autocomplete: async (interaction) => {
        const focused = interaction.options.getFocused(true);
        if (focused.name !== "id" || !interaction.guildId) {
            await interaction.respond([]).catch(() => null);
            return;
        }
        const canManageServer = interaction.memberPermissions?.has(discord_js_1.PermissionFlagsBits.ManageGuild) ?? false;
        const tasks = await (0, scheduler_1.getTasksForGuild)(interaction.guildId, canManageServer ? undefined : interaction.user.id, scheduler_1.AUTOMATION_TASK_TYPES).catch(() => []);
        const rows = tasks.map(t => ({ id: t.id, type: t.type, creatorId: t.creatorId, channelId: t.channelId, executeAt: t.executeAt, intervalMs: t.intervalMs, preview: (0, scheduledPayload_1.scheduledPayloadPreview)(t.payload) }));
        await interaction.respond((0, idSuggestions_1.taskIdSuggestions)(rows, String(focused.value ?? ""), { userId: interaction.user.id, canManageServer })).catch(() => null);
    },
    botPermissions: [discord_js_1.PermissionFlagsBits.SendMessages, discord_js_1.PermissionFlagsBits.EmbedLinks],
    execute: async (interaction) => {
        const sub = interaction.options.getSubcommand();
        const guildId = interaction.guildId;
        const canManage = interaction.memberPermissions?.has(discord_js_1.PermissionFlagsBits.ManageGuild) ?? false;
        try {
            if (sub === "remind") {
                const ms = parseDelay(interaction.options.getString("in", true));
                const message = interaction.options.getString("message", true).trim();
                if (!ms)
                    return await (0, setupKit_1.replyError)(interaction, `❌ ${DURATION_HELP}`);
                if (!message)
                    return await (0, setupKit_1.replyError)(interaction, "❌ The reminder text can't be empty.");
                await interaction.deferReply();
                const executeAt = new Date(Date.now() + ms);
                const task = await (0, scheduler_1.createTask)(guildId, interaction.channelId, interaction.user.id, "reminder", message, executeAt);
                (0, schedulerRunner_1.scheduleTask)(interaction.client, task);
                await interaction.editReply(`✅ Reminder set for <t:${Math.floor(executeAt.getTime() / 1000)}:R>.\n**ID:** \`${task.id}\` · cancel with \`/automation cancel\``);
                return;
            }
            if (sub === "message" || sub === "repeat") {
                if (!canManage) {
                    return await (0, setupKit_1.replyError)(interaction, `❌ Scheduling ${sub === "repeat" ? "a recurring" : "a channel"} message requires **Manage Server**.`);
                }
                if (!(await (0, moduleSwitches_1.moduleEnabled)(guildId, "scheduled")))
                    return await (0, setupKit_1.replyError)(interaction, (0, moduleSwitches_1.moduleOffMessage)("scheduled"));
                const raw = interaction.options.getString(sub === "repeat" ? "interval" : "in", true);
                const ms = parseDelay(raw);
                const message = interaction.options.getString("message", true).trim();
                const selected = interaction.options.getChannel("channel", true);
                if (!ms)
                    return await (0, setupKit_1.replyError)(interaction, `❌ ${DURATION_HELP}`);
                if (sub === "repeat" && ms < exports.MIN_REPEAT_MS)
                    return await (0, setupKit_1.replyError)(interaction, "❌ Repeat at most once a minute; a shorter interval would flood the channel.");
                if (!message)
                    return await (0, setupKit_1.replyError)(interaction, "❌ The message can't be empty.");
                if (selected.type !== undefined && selected.type !== discord_js_1.ChannelType.GuildText) {
                    return await (0, setupKit_1.replyError)(interaction, "❌ Pick a regular text channel; scheduled messages can't be posted in that kind of channel.");
                }
                // Aegis posts on the member's behalf, so they must be able to post there themselves.
                const refusal = (0, channelAccess_1.postRefusal)(await (0, channelAccess_1.memberPermsIn)(interaction, selected.id), selected.id);
                if (refusal)
                    return await (0, setupKit_1.replyError)(interaction, `❌ ${refusal}`);
                const problem = await (0, setupKit_1.botChannelProblem)(interaction.guild, selected, setupKit_1.POST_EMBED_PERMISSIONS);
                if (problem)
                    return await (0, setupKit_1.replyError)(interaction, problem);
                await interaction.deferReply();
                const executeAt = new Date(Date.now() + ms);
                const task = await (0, scheduler_1.createTask)(guildId, selected.id, interaction.user.id, "scheduled", message, executeAt, sub === "repeat" ? ms : undefined);
                (0, schedulerRunner_1.scheduleTask)(interaction.client, task);
                const when = `<t:${Math.floor(executeAt.getTime() / 1000)}:R>`;
                await interaction.editReply({
                    content: sub === "repeat"
                        ? `✅ Recurring message scheduled for <#${selected.id}> starting ${when} (repeats every ${(0, duration_1.formatDurationLong)(Math.round(ms / 1000))}).\n**ID:** \`${task.id}\``
                        : `✅ Message scheduled for <#${selected.id}> ${when}.\n**ID:** \`${task.id}\``,
                    components: [(0, setupKit_1.dashboardRow)(guildId, "automations", "Manage on dashboard")],
                });
                return;
            }
            if (sub === "list") {
                const showAll = interaction.options.getBoolean("all") ?? false;
                if (showAll && !canManage)
                    return await (0, setupKit_1.replyError)(interaction, "❌ Viewing all server tasks requires **Manage Server**.");
                await interaction.deferReply({ flags: discord_js_1.MessageFlags.Ephemeral });
                const tasks = await (0, scheduler_1.getTasksForGuild)(guildId, showAll ? undefined : interaction.user.id, scheduler_1.AUTOMATION_TASK_TYPES);
                const activeIds = new Set((0, schedulerRunner_1.getActiveTaskIds)());
                await (0, listPager_1.replyPagedList)(interaction, {
                    title: showAll ? `📋 All Active Tasks (${tasks.length})` : `📋 Your Active Tasks (${tasks.length})`,
                    lines: tasks.map(t => taskLine(t, activeIds.has(t.id), showAll)),
                    empty: showAll ? "There are no active tasks in this server." : "You have no active tasks or reminders. Set one with `/automation remind`.",
                    perPage: 10,
                    ephemeral: true,
                    note: "Cancel one with /automation cancel",
                });
                return;
            }
            if (sub === "cancel") {
                const id = interaction.options.getString("id", true).trim();
                await interaction.deferReply({ flags: discord_js_1.MessageFlags.Ephemeral });
                const task = (await (0, scheduler_1.getTasksForGuild)(guildId, undefined, scheduler_1.AUTOMATION_TASK_TYPES)).find(t => t.id === id);
                if (!task) {
                    await interaction.editReply(`❌ Task \`${id.slice(0, 40)}\` not found. Use \`/automation list\` to see your active tasks.`);
                    return;
                }
                const isOwner = task.creatorId === interaction.user.id;
                if (!isOwner && !canManage) {
                    await interaction.editReply("❌ You don't have permission to cancel someone else's task.");
                    return;
                }
                // A one-off reminder of your own is cancelled straight away; anything else is confirmed first.
                if (!isOwner || task.intervalMs) {
                    const answer = await (0, confirmation_1.requestConfirmation)(interaction, {
                        content: `🗑️ Cancel this task?\n${taskLine(task, true, true)}`,
                        confirmLabel: "Cancel task",
                    });
                    if (answer !== "confirmed")
                        return;
                }
                (0, schedulerRunner_1.cancelTask)(id);
                const deleted = await (0, scheduler_1.deleteTask)(guildId, id);
                if (!deleted)
                    logger_1.logger.warn(`/automation cancel: DB delete returned false for task ${id} in guild ${guildId}`);
                await interaction.editReply({ content: `✅ Task \`${id}\` has been cancelled.`, components: [] });
                return;
            }
        }
        catch (err) {
            logger_1.logger.error(`Failed to handle /automation ${sub} for guild ${guildId}`, err);
            await (0, setupKit_1.replyError)(interaction, "❌ Something went wrong. Nothing was scheduled or cancelled; try again in a moment.");
        }
    },
};
