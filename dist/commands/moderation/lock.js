"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.command = exports.serverLockTarget = exports.MAX_LOCK_MINUTES = exports.lockDurationMinutes = exports.isLockable = void 0;
const collectorGuard_1 = require("../../utils/collectorGuard");
const logger_1 = require("../../utils/logger");
const discord_js_1 = require("discord.js");
const logging_1 = require("../../services/logging");
const scheduler_1 = require("../../services/scheduler");
const channelLock_1 = require("../../services/channelLock");
const lockNotice_1 = require("../../services/lockNotice");
const channels_1 = require("../../utils/channels");
const lockUndo_1 = require("../../services/lockUndo");
const serverLock_1 = require("../../services/serverLock");
const prompt_1 = require("./lib/prompt");
const presets_1 = require("./lib/presets");
const lockPermissions_1 = require("../../permissions/lockPermissions");
var channelLock_2 = require("../../services/channelLock");
Object.defineProperty(exports, "isLockable", { enumerable: true, get: function () { return channelLock_2.isLockable; } });
Object.defineProperty(exports, "lockDurationMinutes", { enumerable: true, get: function () { return channelLock_2.lockDurationMinutes; } });
Object.defineProperty(exports, "MAX_LOCK_MINUTES", { enumerable: true, get: function () { return channelLock_2.MAX_LOCK_MINUTES; } });
var serverLock_2 = require("../../services/serverLock");
Object.defineProperty(exports, "serverLockTarget", { enumerable: true, get: function () { return serverLock_2.serverLockTarget; } });
exports.command = {
    data: new discord_js_1.SlashCommandBuilder()
        .setName("lock")
        .setDescription("Lock or unlock channels to control @everyone message permissions.")
        .addSubcommand(sub => sub
        .setName("channel")
        .setDescription("Lock a channel to prevent @everyone from sending messages.")
        .addChannelOption(opt => opt.setName("channel").setDescription("Channel to lock (defaults to current channel)").setRequired(false))
        .addStringOption(opt => opt.setName("reason").setDescription("Reason for locking (suggestions as you type)").setMaxLength(512).setRequired(false).setAutocomplete(true))
        .addIntegerOption(opt => opt
        .setName("duration_minutes")
        .setDescription("Auto-unlock after this many minutes (0 = no auto-unlock)")
        .setRequired(false)
        .setMinValue(0)
        .setMaxValue(1440))
        .addStringOption(opt => opt
        .setName("duration")
        .setDescription("Auto-unlock after e.g. 90m, 6h or 2d (up to 7 days); instead of duration_minutes")
        .setMaxLength(32)
        .setRequired(false))
        .addStringOption(opt => opt.setName("message").setDescription("Custom message to post in the locked channel").setMaxLength(lockNotice_1.LOCK_MESSAGE_MAX).setRequired(false)))
        .addSubcommand(sub => sub
        .setName("category")
        .setDescription("Lock every channel in a category.")
        .addChannelOption(opt => opt.setName("category").setDescription("Category to lock").addChannelTypes(discord_js_1.ChannelType.GuildCategory).setRequired(true))
        .addStringOption(opt => opt.setName("reason").setDescription("Reason for locking (suggestions as you type)").setMaxLength(512).setRequired(false).setAutocomplete(true))
        .addIntegerOption(opt => opt
        .setName("duration_minutes")
        .setDescription("Auto-unlock after this many minutes (0 = no auto-unlock)")
        .setRequired(false)
        .setMinValue(0)
        .setMaxValue(1440))
        .addStringOption(opt => opt
        .setName("duration")
        .setDescription("Auto-unlock after e.g. 90m, 6h or 2d (up to 7 days); instead of duration_minutes")
        .setMaxLength(32)
        .setRequired(false))
        .addStringOption(opt => opt.setName("message").setDescription("Custom message to post in each locked channel").setMaxLength(lockNotice_1.LOCK_MESSAGE_MAX).setRequired(false)))
        .addSubcommand(sub => sub
        .setName("unlock")
        .setDescription("Unlock a previously locked channel.")
        .addChannelOption(opt => opt.setName("channel").setDescription("Channel to unlock (defaults to current channel)").setRequired(false))
        .addStringOption(opt => opt.setName("reason").setDescription("Reason for unlocking (suggestions as you type)").setMaxLength(512).setRequired(false).setAutocomplete(true))
        .addChannelOption(opt => opt.setName("category").setDescription("Unlock every channel in this category instead").addChannelTypes(discord_js_1.ChannelType.GuildCategory).setRequired(false)))
        .addSubcommand(sub => sub
        .setName("server")
        .setDescription("Emergency: lock ALL text channels (requires Administrator).")
        .addStringOption(opt => opt.setName("reason").setDescription("Reason for the lockdown (suggestions as you type)").setMaxLength(512).setRequired(false).setAutocomplete(true)))
        .addSubcommand(sub => sub
        .setName("status")
        .setDescription("Check the current lock status of a channel.")
        .addChannelOption(opt => opt.setName("channel").setDescription("Channel to check (defaults to current)").setRequired(false)))
        .setDefaultMemberPermissions(discord_js_1.PermissionFlagsBits.ManageChannels),
    guildOnly: true,
    // Moderators keep the usual channel-moderation permission. Aegis itself only
    // edits the @everyone overwrite, which Discord gates on Manage Roles (plus
    // View Channel and Send Messages in the channel, checked per channel below).
    userPermissions: [discord_js_1.PermissionFlagsBits.ManageChannels],
    botPermissions: [lockPermissions_1.LOCK_BOT_PERMISSION],
    autocomplete: async (interaction) => {
        const focused = interaction.options.getFocused(true);
        const presets = interaction.options.getSubcommand(false) === "unlock" ? presets_1.UNLOCK_REASON_PRESETS : presets_1.LOCK_REASON_PRESETS;
        await interaction.respond(focused.name === "reason" ? (0, presets_1.presetSuggestions)(String(focused.value ?? ""), presets) : []);
    },
    execute: async (interaction) => {
        const sub = interaction.options.getSubcommand();
        const reason = interaction.options.getString("reason")?.trim() || "No reason provided.";
        const guildId = interaction.guildId;
        const guild = interaction.guild;
        // Status
        if (sub === "status") {
            const targetChannel = (interaction.options.getChannel("channel") ?? interaction.channel);
            if (targetChannel && ((0, channels_1.isObfuscatedChannel)(targetChannel) || (0, channels_1.isObfuscatedChannel)(guild.channels.cache.get(targetChannel.id)))) {
                return interaction.reply({ content: `❌ ${(0, channels_1.hiddenChannelMessage)(targetChannel.id)}`, flags: discord_js_1.MessageFlags.Ephemeral });
            }
            if (!targetChannel || !("permissionOverwrites" in targetChannel)) {
                return interaction.reply({ content: "❌ Invalid channel.", flags: discord_js_1.MessageFlags.Ephemeral });
            }
            if (targetChannel.isThread?.()) {
                return interaction.reply({ content: "❌ Target is a thread channel — check the parent text channel status instead.", flags: discord_js_1.MessageFlags.Ephemeral });
            }
            const overwrite = targetChannel.permissionOverwrites.cache.get(guild.roles.everyone.id);
            const isLocked = overwrite?.deny.has(discord_js_1.PermissionFlagsBits.SendMessages) ?? false;
            const pendingUnlocks = await (0, scheduler_1.getTasksForChannel)(guildId, targetChannel.id, "channel_unlock").catch(() => []);
            const hasPendingUnlock = pendingUnlocks.length > 0;
            const embed = new discord_js_1.EmbedBuilder()
                .setColor(isLocked ? 0xED4245 : 0x57F287)
                .setTitle(isLocked ? "🔒 Channel is Locked" : "🔓 Channel is Open")
                .addFields({ name: "📌 Channel", value: `<#${targetChannel.id}>`, inline: true }, { name: "📊 Status", value: isLocked ? "🔒 Locked — @everyone cannot send" : "🔓 Open — @everyone can send", inline: true }, { name: "⏰ Auto-Unlock Pending", value: hasPendingUnlock ? "Yes" : "No", inline: true })
                .setTimestamp();
            return interaction.reply({ embeds: [embed], flags: discord_js_1.MessageFlags.Ephemeral });
        }
        // Server lockdown
        if (sub === "server") {
            if (!interaction.memberPermissions?.has(discord_js_1.PermissionFlagsBits.Administrator)) {
                return interaction.reply({ content: "❌ Server lockdown requires **Administrator** permission.", flags: discord_js_1.MessageFlags.Ephemeral });
            }
            const warningEmbed = new discord_js_1.EmbedBuilder()
                .setColor(0xED4245)
                .setTitle("🚨 Emergency Server Lockdown")
                .setDescription("⚠️ This will **lock every text channel** in the server, preventing all members from sending messages.\n\n" +
                "This is intended for emergencies (raids, spam attacks, etc.). Use `/lock unlock` to restore individual channels.")
                .addFields({ name: "📝 Reason", value: reason, inline: false }, { name: "🛡️ Moderator", value: interaction.user.tag, inline: true })
                .setFooter({ text: "This prompt expires in 20 seconds." })
                .setTimestamp();
            const confirmRow = new discord_js_1.ActionRowBuilder().addComponents(new discord_js_1.ButtonBuilder()
                .setCustomId("lockdown_confirm")
                .setLabel("Activate Lockdown")
                .setStyle(discord_js_1.ButtonStyle.Danger)
                .setEmoji("🔒"), new discord_js_1.ButtonBuilder()
                .setCustomId("lockdown_cancel")
                .setLabel("Cancel")
                .setStyle(discord_js_1.ButtonStyle.Secondary)
                .setEmoji("✖️"));
            const prompt = await (0, prompt_1.replyEphemeralPrompt)(interaction, { embeds: [warningEmbed], components: [confirmRow] });
            const confirmCollector = prompt.createMessageComponentCollector({
                componentType: discord_js_1.ComponentType.Button,
                time: 20_000,
                filter: (i) => i.user.id === interaction.user.id,
                max: 1,
            });
            confirmCollector.on("collect", (i) => (0, collectorGuard_1.guardCollect)("lock-server", i, async () => {
                if (i.customId === "lockdown_cancel") {
                    await i.update({ content: "❌ Lockdown cancelled.", embeds: [], components: [] });
                    return;
                }
                await i.deferUpdate();
                try {
                    const allChannels = await guild.channels.fetch().catch(() => null);
                    const channelCollection = allChannels ?? guild.channels.cache;
                    const { locked, skipped, failed } = await (0, serverLock_1.lockServerChannels)(guild, channelCollection.values());
                    const resultEmbed = new discord_js_1.EmbedBuilder()
                        .setColor(0xED4245)
                        .setTitle("🔒 Server Lockdown Active")
                        .setDescription(`**${locked}** channel(s) have been locked. Members cannot send messages until the lockdown is lifted.${(0, serverLock_1.serverLockWarning)({ locked, skipped, failed })}`)
                        .addFields({ name: "📝 Reason", value: reason, inline: false }, { name: "🛡️ Moderator", value: interaction.user.tag, inline: true }, { name: "📌 Channels", value: `${locked} locked`, inline: true })
                        .setFooter({ text: "Use /lock unlock per channel, or next time /incident start, which restores everything on its own." })
                        .setTimestamp();
                    await i.editReply({ content: null, embeds: [resultEmbed], components: [] });
                    await (0, logging_1.sendGuildLog)(interaction.client, guildId, {
                        title: "🚨 Server Lockdown Activated",
                        color: 0xED4245,
                        description: `**Channels Locked:** ${locked}\n**Reason:** ${reason}\n**Moderator:** ${interaction.user.tag}`,
                    }, "modActions");
                }
                catch (err) {
                    logger_1.logger.error(`Failed to lockdown server in guild ${guildId}`, err);
                    await i.editReply({ content: "❌ Failed to activate lockdown.", embeds: [], components: [] });
                }
            }));
            confirmCollector.on("end", async (_, stopReason) => {
                if (stopReason === "time") {
                    await interaction.editReply({ content: "⏰ Lockdown confirmation timed out.", embeds: [], components: [] }).catch(() => null);
                }
            });
            return;
        }
        const customMessage = interaction.options.getString("message");
        const moderator = { id: interaction.user.id, tag: interaction.user.tag };
        // Auto-unlock length: the friendly "duration" text or the older duration_minutes (not both).
        const lockLength = sub === "channel" || sub === "category"
            ? (0, channelLock_1.lockDurationMinutes)(interaction.options.getInteger("duration_minutes"), interaction.options.getString("duration"))
            : { minutes: 0 };
        if ("error" in lockLength) {
            return interaction.reply({ content: `❌ ${lockLength.error}`, flags: discord_js_1.MessageFlags.Ephemeral });
        }
        // Category lock / unlock
        const category = sub === "category" || sub === "unlock" ? interaction.options.getChannel("category") : null;
        if (category) {
            if (category.type !== discord_js_1.ChannelType.GuildCategory) {
                return interaction.reply({ content: "❌ Please pick a category.", flags: discord_js_1.MessageFlags.Ephemeral });
            }
            const isLocking = sub === "category";
            const durationMinutes = isLocking ? lockLength.minutes : 0;
            await interaction.deferReply();
            const children = (0, channelLock_1.categoryChildren)(guild, category.id);
            if (children.length === 0) {
                await interaction.editReply(`⚠️ <#${category.id}> has no channels I can ${isLocking ? "lock" : "unlock"}.`);
                return;
            }
            let done = 0;
            const failed = [];
            let autoUnlockText = "None";
            const me = guild.members.me;
            for (const ch of children) {
                if ((0, lockPermissions_1.lockMissing)(me ? ch.permissionsFor(me) : null, me?.permissions).length) {
                    failed.push(`<#${ch.id}> (needs Manage Roles + Send Messages)`);
                    continue;
                }
                try {
                    const result = await (0, channelLock_1.applyLock)(interaction.client, guild, ch, isLocking, durationMinutes, moderator);
                    if (result !== "None")
                        autoUnlockText = result;
                    done++;
                    if (isLocking && ch.isTextBased()) {
                        await (0, channelLock_1.postLockNotice)(ch, (0, lockNotice_1.buildLockNoticeText)({ reason, customMessage, autoUnlockText: durationMinutes > 0 ? result : null }), moderator.tag);
                    }
                }
                catch (err) {
                    logger_1.logger.warn(`Failed to ${isLocking ? "lock" : "unlock"} ${ch.id} in category ${category.id}`, err);
                    failed.push(`<#${ch.id}>`);
                }
            }
            const embed = new discord_js_1.EmbedBuilder()
                .setColor(isLocking ? 0xED4245 : 0x57F287)
                .setTitle(isLocking ? "🔒 Category Locked" : "🔓 Category Unlocked")
                .addFields({ name: "📁 Category", value: `<#${category.id}>`, inline: true }, { name: "📌 Channels", value: `${done} of ${children.length}`, inline: true }, { name: "🛡️ Moderator", value: interaction.user.tag, inline: true }, { name: "📝 Reason", value: reason, inline: false }, ...(isLocking ? [{ name: "⏰ Auto-Unlock", value: autoUnlockText, inline: true }] : []), ...(failed.length ? [{ name: "⚠️ Failed", value: failed.join(", ").slice(0, 1000), inline: false }] : []))
                .setTimestamp();
            await interaction.editReply({ embeds: [embed] });
            await (0, logging_1.sendGuildLog)(interaction.client, guildId, {
                title: isLocking ? "🔒 Category Locked" : "🔓 Category Unlocked",
                color: isLocking ? 0xED4245 : 0x57F287,
                description: `**Category:** <#${category.id}> (${done}/${children.length} channels)\n**Reason:** ${reason}\n**Moderator:** ${interaction.user.tag}${isLocking && durationMinutes > 0 ? `\n**Auto-Unlock:** ${autoUnlockText}` : ""}`,
            }, "modActions");
            return;
        }
        // Single channel lock / unlock. Problems with the target are answered
        // privately before anything is posted in the channel.
        const picked = interaction.options.getChannel("channel");
        const targetChannel = (picked ? guild.channels.cache.get(picked.id) ?? null : interaction.channel);
        const verb = sub === "channel" ? "lock" : "unlock";
        const refuse = (content) => interaction.reply({ content, flags: discord_js_1.MessageFlags.Ephemeral });
        if (targetChannel?.isThread()) {
            return refuse("❌ Threads inherit permissions from their parent channel. Please lock the parent channel instead.");
        }
        if ((0, channels_1.isObfuscatedChannel)(targetChannel))
            return refuse(`❌ ${(0, channels_1.hiddenChannelMessage)(targetChannel.id)}`);
        if (!(0, channelLock_1.isLockable)(targetChannel))
            return refuse("❌ Invalid channel — please select a text channel.");
        const me = guild.members.me;
        const missing = (0, lockPermissions_1.lockMissing)(me ? targetChannel.permissionsFor(me) : null, me?.permissions);
        if (missing.length)
            return refuse((0, lockPermissions_1.lockPermissionMessage)(targetChannel.id, missing, verb));
        await interaction.deferReply();
        try {
            const isLocking = sub === "channel";
            const durationMinutes = isLocking ? lockLength.minutes : 0;
            const undo = (0, lockUndo_1.offerLockUndo)(interaction, targetChannel, isLocking);
            const autoUnlockText = await (0, channelLock_1.applyLock)(interaction.client, guild, targetChannel, isLocking, durationMinutes, moderator);
            const embed = new discord_js_1.EmbedBuilder()
                .setColor(isLocking ? 0xED4245 : 0x57F287)
                .setTitle(isLocking ? "🔒 Channel Locked" : "🔓 Channel Unlocked")
                .addFields({ name: "📌 Channel", value: `<#${targetChannel.id}>`, inline: true }, { name: "📝 Reason", value: reason, inline: false }, { name: "🛡️ Moderator", value: interaction.user.tag, inline: true }, ...(isLocking ? [{ name: "⏰ Auto-Unlock", value: autoUnlockText, inline: true }] : []))
                .setTimestamp();
            await undo.attach(await interaction.editReply({ embeds: [embed], components: undo.rows }));
            await (0, logging_1.sendGuildLog)(interaction.client, guildId, {
                title: isLocking ? "🔒 Channel Locked" : "🔓 Channel Unlocked",
                color: isLocking ? 0xED4245 : 0x57F287,
                description: `**Channel:** <#${targetChannel.id}>\n**Reason:** ${reason}\n**Moderator:** ${interaction.user.tag}${isLocking && durationMinutes > 0 ? `\n**Auto-Unlock:** ${autoUnlockText}` : ""}`,
            }, "modActions");
            if (isLocking && targetChannel.isTextBased() && (0, lockNotice_1.shouldPostLockNotice)(targetChannel.id, interaction.channelId, Boolean(customMessage?.trim()))) {
                await (0, channelLock_1.postLockNotice)(targetChannel, (0, lockNotice_1.buildLockNoticeText)({ reason, customMessage, autoUnlockText: durationMinutes > 0 ? autoUnlockText : null }), moderator.tag);
            }
        }
        catch (err) {
            logger_1.logger.error(`Failed to ${sub} channel in guild ${guildId}`, err);
            await interaction.editReply((0, lockPermissions_1.lockFailureMessage)(targetChannel.id, err, verb));
        }
    },
};
exports.default = exports.command;
