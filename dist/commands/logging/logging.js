"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.command = void 0;
const collectorGuard_1 = require("../../utils/collectorGuard");
const discord_js_1 = require("discord.js");
const configuration_1 = require("../../services/configuration");
const logging_1 = require("../../services/logging");
const logger_1 = require("../../utils/logger");
const setupKit_1 = require("../config/kit/setupKit");
const panel_1 = require("./logging/panel");
const PAGE = "settings/logging";
/** The interactive status card. Each click re-reads the settings so a dashboard change isn't overwritten. */
async function showStatus(interaction) {
    const guildId = interaction.guildId;
    const config = await (0, configuration_1.getGuildConfig)(guildId);
    const sent = await interaction.reply({
        embeds: [(0, panel_1.buildLoggingEmbed)(config)],
        components: (0, panel_1.buildLoggingButtons)(config, guildId),
        flags: discord_js_1.MessageFlags.Ephemeral,
        withResponse: true,
    });
    const message = sent.resource?.message;
    if (!message)
        return;
    const collector = message.createMessageComponentCollector({
        componentType: discord_js_1.ComponentType.Button,
        time: 120_000,
        filter: (i) => i.user.id === interaction.user.id,
    });
    collector.on("collect", (i) => (0, collectorGuard_1.guardCollect)("logging", i, async () => {
        await i.deferUpdate();
        const fresh = await (0, configuration_1.getGuildConfig)(guildId);
        let saved;
        if (i.customId.startsWith("log_cat_")) {
            const key = i.customId.slice("log_cat_".length);
            if (!(0, panel_1.isLogCategoryKey)(key))
                return;
            const cats = (0, panel_1.fullCategoryMap)(fresh.logCategories);
            cats[key] = !cats[key];
            saved = await (0, configuration_1.updateGuildConfig)(guildId, { logCategories: cats });
        }
        else if (i.customId === "log_toggle_master") {
            if (!fresh.loggingEnabled && !fresh.loggingChannelId) {
                await i.followUp({ content: "❌ Set a log channel with `/logging channel` before turning logging on.", flags: discord_js_1.MessageFlags.Ephemeral });
                return;
            }
            saved = await (0, configuration_1.updateGuildConfig)(guildId, { loggingEnabled: !fresh.loggingEnabled });
        }
        else if (i.customId === "log_send_test") {
            const ok = await (0, logging_1.sendGuildLog)(interaction.client, guildId, (0, panel_1.testLogEntry)(interaction.user.id));
            await i.followUp({ content: ok ? `✅ Test log sent to <#${fresh.loggingChannelId}>.` : (0, panel_1.testFailureReason)(fresh), flags: discord_js_1.MessageFlags.Ephemeral });
            return;
        }
        else {
            return;
        }
        await i.editReply({ embeds: [(0, panel_1.buildLoggingEmbed)(saved)], components: (0, panel_1.buildLoggingButtons)(saved, guildId) });
    }));
    collector.on("end", async () => {
        await interaction.editReply({ components: [(0, setupKit_1.dashboardRow)(guildId, PAGE)] }).catch(() => null);
    });
}
exports.command = {
    data: new discord_js_1.SlashCommandBuilder()
        .setName("logging")
        .setDescription("Choose the server log channel and which events get logged.")
        .addSubcommand(sub => sub
        .setName("channel")
        .setDescription("Set the channel where log entries are posted (also turns logging on).")
        .addChannelOption(opt => opt.setName("channel").setDescription("Text channel Aegis can post embeds in").addChannelTypes(discord_js_1.ChannelType.GuildText).setRequired(true)))
        .addSubcommand(sub => sub
        .setName("toggle")
        .setDescription("Turn all logging on or off (keeps the channel and categories).")
        .addBooleanOption(opt => opt.setName("enabled").setDescription("True to log events, false to stop").setRequired(true)))
        .addSubcommand(sub => sub.setName("status").setDescription("See the log settings and switch event categories on or off with buttons."))
        .addSubcommand(sub => sub
        .setName("test")
        .setDescription("Post a test entry to check that logging works.")
        .addStringOption(opt => opt.setName("category").setDescription("Test the channel one category posts to (default: the main log channel)").addChoices(...panel_1.LOG_CATEGORY_CHOICES)))
        .addSubcommand(sub => sub
        .setName("category")
        .setDescription("Turn one event category on or off without opening the status card.")
        .addStringOption(opt => opt.setName("category").setDescription("Event category").setRequired(true).addChoices(...panel_1.LOG_CATEGORY_CHOICES))
        .addBooleanOption(opt => opt.setName("enabled").setDescription("True to log it, false to stop").setRequired(true)))
        .setDefaultMemberPermissions(discord_js_1.PermissionFlagsBits.ManageGuild),
    guildOnly: true,
    userPermissions: [discord_js_1.PermissionFlagsBits.ManageGuild],
    execute: async (interaction) => {
        const sub = interaction.options.getSubcommand();
        const guildId = interaction.guildId;
        if (sub === "status") {
            await showStatus(interaction);
            return;
        }
        await interaction.deferReply({ flags: discord_js_1.MessageFlags.Ephemeral });
        try {
            if (sub === "channel") {
                const channel = interaction.options.getChannel("channel", true);
                if (channel.type !== undefined && channel.type !== discord_js_1.ChannelType.GuildText) {
                    await interaction.editReply("❌ Pick a regular text channel; Aegis can't post log entries in that kind of channel.");
                    return;
                }
                const problem = await (0, setupKit_1.botChannelProblem)(interaction.guild, channel, setupKit_1.POST_EMBED_PERMISSIONS);
                if (problem) {
                    await interaction.editReply(problem);
                    return;
                }
                // Only these two fields: saving the whole config could undo a change made on the dashboard meanwhile.
                const saved = await (0, configuration_1.updateGuildConfig)(guildId, { loggingChannelId: channel.id, loggingEnabled: true });
                const posted = await (0, logging_1.sendGuildLog)(interaction.client, guildId, {
                    title: "📋 Logging Channel Configured",
                    color: 0x3498DB,
                    description: `This channel has been set as the log output by <@${interaction.user.id}>.\n\nServer events will now be reported here.`,
                });
                await interaction.editReply({
                    embeds: [
                        new discord_js_1.EmbedBuilder()
                            .setColor(posted ? 0x57F287 : 0xFEE75C)
                            .setTitle("✅ Logging Channel Set")
                            .setDescription(`Logs will now be posted to <#${channel.id}>. Logging is **enabled**.${posted ? "" : "\n⚠️ The confirmation entry couldn't be posted there; run `/logging test` to check."}`)
                            .addFields({ name: "📊 Categories on", value: String(Object.values((0, panel_1.fullCategoryMap)(saved.logCategories)).filter(Boolean).length) + " of 8", inline: true }, { name: "💡 Tip", value: "Use `/logging status` to choose which events are logged.", inline: false })
                            .setTimestamp(),
                    ],
                    components: [(0, setupKit_1.dashboardRow)(guildId, PAGE)],
                });
                return;
            }
            if (sub === "toggle") {
                const enabled = interaction.options.getBoolean("enabled", true);
                const config = await (0, configuration_1.getGuildConfig)(guildId);
                if (enabled && !config.loggingChannelId) {
                    await interaction.editReply("❌ There's no log channel yet. Run `/logging channel` to pick one; that turns logging on too.");
                    return;
                }
                await (0, configuration_1.updateGuildConfig)(guildId, { loggingEnabled: enabled });
                await interaction.editReply({
                    embeds: [
                        new discord_js_1.EmbedBuilder()
                            .setColor(enabled ? 0x57F287 : 0xED4245)
                            .setTitle(enabled ? "✅ Logging Enabled" : "🔴 Logging Disabled")
                            .setDescription(enabled
                            ? `Server events will now be logged to <#${config.loggingChannelId}>.`
                            : "Server events will no longer be logged until re-enabled. Your channel and categories are kept.")
                            .setTimestamp(),
                    ],
                    components: [(0, setupKit_1.dashboardRow)(guildId, PAGE)],
                });
                return;
            }
            if (sub === "category") {
                const key = interaction.options.getString("category", true);
                const enabled = interaction.options.getBoolean("enabled", true);
                if (!(0, panel_1.isLogCategoryKey)(key)) {
                    await interaction.editReply("❌ Unknown log category. Pick one from the list.");
                    return;
                }
                const config = await (0, configuration_1.getGuildConfig)(guildId);
                const cats = (0, panel_1.fullCategoryMap)(config.logCategories);
                cats[key] = enabled;
                const saved = await (0, configuration_1.updateGuildConfig)(guildId, { logCategories: cats });
                const note = !saved.loggingEnabled || !saved.loggingChannelId ? "\n⚠️ Logging itself is off or has no channel, so nothing is posted yet." : "";
                await interaction.editReply({
                    content: `✅ **${(0, panel_1.categoryLabel)(key)}** logging is now **${(0, logging_1.isLogCategoryOn)(saved.logCategories, key) ? "on" : "off"}**.${note}`,
                    components: [(0, setupKit_1.dashboardRow)(guildId, PAGE)],
                });
                return;
            }
            if (sub === "test") {
                const raw = interaction.options.getString("category");
                const category = (0, panel_1.isLogCategoryKey)(raw) ? raw : null;
                const config = await (0, configuration_1.getGuildConfig)(guildId);
                if (!config.loggingChannelId) {
                    await interaction.editReply("❌ No logging channel set. Use `/logging channel` first.");
                    return;
                }
                const ok = await (0, logging_1.sendGuildLog)(interaction.client, guildId, (0, panel_1.testLogEntry)(interaction.user.id, category), category ?? undefined);
                if (!ok) {
                    await interaction.editReply((0, panel_1.testFailureReason)(config, category));
                    return;
                }
                const target = (category && config.logChannels?.[category]) || config.loggingChannelId;
                await interaction.editReply({
                    embeds: [
                        new discord_js_1.EmbedBuilder()
                            .setColor(0x57F287)
                            .setTitle("✅ Test Log Sent")
                            .setDescription(`A test entry was posted in <#${target}>.`)
                            .setTimestamp(),
                    ],
                });
            }
        }
        catch (err) {
            logger_1.logger.error(`Failed to handle /logging ${sub} for guild ${guildId}`, err);
            await interaction.editReply("❌ Couldn't update the logging settings. Nothing was changed; try again in a moment.").catch(() => null);
        }
    },
};
exports.default = exports.command;
