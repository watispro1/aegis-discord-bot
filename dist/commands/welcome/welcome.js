"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.command = void 0;
const collectorGuard_1 = require("../../utils/collectorGuard");
const discord_js_1 = require("discord.js");
const modal_1 = require("../../utils/modal");
const configuration_1 = require("../../services/configuration");
const communityLogic_1 = require("../../services/communityLogic");
const welcomeTest_1 = require("../../services/welcomeTest");
const hierarchy_1 = require("../../permissions/hierarchy");
const logger_1 = require("../../utils/logger");
const setupKit_1 = require("../config/kit/setupKit");
const view_1 = require("./welcome/view");
const PAGE = "settings/welcome";
/** Resolve template variables with the invoking moderator as a stand-in for the new member. */
function applyVariables(text, interaction) {
    return (0, communityLogic_1.renderWelcomeTemplate)(text, {
        userId: interaction.user.id,
        username: interaction.user.username,
        serverName: interaction.guild?.name ?? "this server",
        memberCount: interaction.guild?.memberCount ?? null,
    });
}
function previewEmbed(message, interaction) {
    const text = message
        ? applyVariables(message, interaction)
        : `👋 Welcome to **${interaction.guild.name}**, <@${interaction.user.id}>! You are member #${interaction.guild.memberCount}.`;
    return new discord_js_1.EmbedBuilder()
        .setColor(0x5865F2)
        .setTitle("👁️ Welcome Message Preview")
        .setDescription(text.slice(0, 4096))
        .setThumbnail(interaction.user.displayAvatarURL())
        .setFooter({ text: "Variables are resolved with your account as a stand-in." })
        .setTimestamp();
}
async function showStatus(interaction) {
    const guildId = interaction.guildId;
    const icon = interaction.guild.iconURL() ?? null;
    const config = await (0, configuration_1.getGuildConfig)(guildId);
    const sent = await interaction.reply({
        embeds: [(0, view_1.buildWelcomeStatus)(config, icon)], components: [(0, view_1.buildWelcomeButtons)(config, guildId)],
        flags: discord_js_1.MessageFlags.Ephemeral, withResponse: true, allowedMentions: { parse: [] },
    });
    const message = sent.resource?.message;
    if (!message)
        return;
    const collector = message.createMessageComponentCollector({ componentType: discord_js_1.ComponentType.Button, time: 120_000, filter: (i) => i.user.id === interaction.user.id });
    collector.on("collect", (i) => (0, collectorGuard_1.guardCollect)("welcome", i, async () => {
        await i.deferUpdate();
        let fresh = await (0, configuration_1.getGuildConfig)(guildId);
        if (i.customId === "welcome_preview_btn") {
            await i.followUp({ embeds: [previewEmbed(fresh.welcomeMessage, interaction)], flags: discord_js_1.MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
            return;
        }
        if (i.customId === "welcome_toggle_on" || i.customId === "welcome_toggle_off") {
            fresh = await (0, configuration_1.updateGuildConfig)(guildId, { welcomeEnabled: i.customId === "welcome_toggle_on" });
            await i.editReply({ embeds: [(0, view_1.buildWelcomeStatus)(fresh, icon)], components: [(0, view_1.buildWelcomeButtons)(fresh, guildId)] });
        }
    }));
    collector.on("end", async () => {
        await interaction.editReply({ components: [(0, setupKit_1.dashboardRow)(guildId, PAGE)] }).catch(() => null);
    });
}
async function editMessage(interaction) {
    const guildId = interaction.guildId;
    const config = await (0, configuration_1.getGuildConfig)(guildId);
    const modal = new discord_js_1.ModalBuilder()
        .setCustomId((0, modal_1.scopedModalId)("welcome_msg_modal", interaction.id))
        .setTitle("Welcome Message Editor");
    const msgInput = new discord_js_1.TextInputBuilder()
        .setCustomId("welcome_msg_input")
        .setLabel("Welcome message")
        .setStyle(discord_js_1.TextInputStyle.Paragraph)
        // The settings store keeps at most 1000 characters; a longer one used to fall back to the default unseen.
        .setMaxLength(view_1.WELCOME_MESSAGE_MAX)
        .setRequired(true)
        .setPlaceholder("e.g. Welcome to {server}, {user}! You are member #{count} 🎉")
        .setValue((config.welcomeMessage ?? "").slice(0, view_1.WELCOME_MESSAGE_MAX));
    const hintInput = new discord_js_1.TextInputBuilder()
        .setCustomId("welcome_hint")
        .setLabel("Variables you can use (this box is ignored)")
        .setStyle(discord_js_1.TextInputStyle.Short)
        .setRequired(false)
        .setMaxLength(100)
        .setValue("{user} {username} {server} {count} {memberOrdinal}");
    modal.addComponents(new discord_js_1.ActionRowBuilder().addComponents(msgInput), new discord_js_1.ActionRowBuilder().addComponents(hintInput));
    await interaction.showModal(modal);
    const modalResponse = await interaction.awaitModalSubmit({
        time: 300_000,
        filter: (m) => m.user.id === interaction.user.id && m.customId === (0, modal_1.scopedModalId)("welcome_msg_modal", interaction.id),
    }).catch(() => null);
    if (!modalResponse)
        return;
    await modalResponse.deferReply({ flags: discord_js_1.MessageFlags.Ephemeral });
    const newMsg = modalResponse.fields.getTextInputValue("welcome_msg_input").trim();
    const problem = (0, view_1.welcomeMessageProblem)(newMsg);
    if (problem) {
        await modalResponse.editReply(problem);
        return;
    }
    const saved = await (0, configuration_1.updateGuildConfig)(guildId, { welcomeMessage: newMsg });
    const unknown = (0, view_1.unknownVariables)(newMsg);
    const notes = [
        unknown.length ? `⚠️ ${unknown.map(v => `\`${v}\``).join(", ")} isn't a variable Aegis fills in, so it will appear as typed.` : "",
        !saved.welcomeEnabled || !saved.welcomeChannelId ? "ℹ️ Welcoming is off or has no channel yet, so this won't be sent until you run `/welcome channel`." : "",
    ].filter(Boolean).join("\n");
    await modalResponse.editReply({
        content: notes || undefined,
        embeds: [
            new discord_js_1.EmbedBuilder()
                .setColor(0x57F287)
                .setTitle("✅ Welcome Message Updated")
                .addFields({ name: "📝 New Message (raw)", value: `\`\`\`\n${newMsg.replace(/`/g, "ˋ").slice(0, 900)}\n\`\`\``, inline: false }, { name: "👁️ Preview", value: applyVariables(newMsg, interaction).slice(0, 1024), inline: false })
                .setFooter({ text: "Variables are substituted when a member actually joins. Run /welcome test to post it for real." })
                .setTimestamp(),
        ],
        components: [(0, setupKit_1.dashboardRow)(guildId, PAGE)],
        allowedMentions: { parse: [] },
    });
}
async function setRole(interaction) {
    const guild = interaction.guild;
    const role = interaction.options.getRole("role");
    const clear = interaction.options.getBoolean("clear") ?? false;
    if (!role && !clear) {
        const cfg = await (0, configuration_1.getGuildConfig)(guild.id);
        return (0, setupKit_1.replyError)(interaction, cfg.welcomeRoleId ? `🎭 New members get <@&${cfg.welcomeRoleId}>. Pick another \`role\`, or set \`clear\` to stop.` : "🎭 No auto-role is set. Pick a `role` to give every new member.");
    }
    if (role && clear)
        return (0, setupKit_1.replyError)(interaction, "❌ Pick a `role` **or** set `clear`, not both.");
    if (role) {
        const problem = (0, setupKit_1.botRoleProblem)(guild, role, "as the welcome role");
        if (problem)
            return (0, setupKit_1.replyError)(interaction, problem);
        const tooHigh = (0, hierarchy_1.roleAboveActor)({
            ownerId: guild.ownerId, actorId: interaction.user.id,
            actorTopPosition: await (0, hierarchy_1.memberTopRolePosition)(guild, interaction.user.id), roles: [role],
        });
        if (tooHigh)
            return (0, setupKit_1.replyError)(interaction, `❌ You can't use <@&${role.id}> as the welcome role: it is equal to or above your highest role.`);
    }
    await (0, configuration_1.updateGuildConfig)(guild.id, { welcomeRoleId: role?.id ?? null });
    await interaction.reply({
        content: role ? `✅ New members will get <@&${role.id}> when they join (after membership screening, if it's on).` : "✅ New members no longer get an auto-role.",
        components: [(0, setupKit_1.dashboardRow)(guild.id, PAGE)],
        flags: discord_js_1.MessageFlags.Ephemeral,
        allowedMentions: { parse: [] },
    });
}
exports.command = {
    data: new discord_js_1.SlashCommandBuilder()
        .setName("welcome")
        .setDescription("Greet new members: channel, message, auto-role, preview and test.")
        .addSubcommand(sub => sub.setName("status").setDescription("See the welcome settings with on/off and preview buttons."))
        .addSubcommand(sub => sub
        .setName("channel")
        .setDescription("Set the channel where welcome messages are posted (also turns welcoming on).")
        .addChannelOption(opt => opt.setName("channel").setDescription("Channel new members can see").addChannelTypes(discord_js_1.ChannelType.GuildText, discord_js_1.ChannelType.GuildAnnouncement).setRequired(true)))
        .addSubcommand(sub => sub.setName("message").setDescription("Open a form to write the welcome message (up to 1000 characters)."))
        .addSubcommand(sub => sub.setName("preview").setDescription("Preview the welcome message with you as the new member (only you see it)."))
        .addSubcommand(sub => sub
        .setName("test")
        .setDescription("Post the saved welcome or goodbye message in its channel, with you as the member.")
        .addStringOption(opt => opt.setName("type").setDescription("Which message to test (default: welcome)").setRequired(false)
        .addChoices({ name: "Welcome", value: "welcome" }, { name: "Goodbye", value: "goodbye" })))
        .addSubcommand(sub => sub
        .setName("toggle")
        .setDescription("Turn welcome messages on or off (keeps the channel and text).")
        .addBooleanOption(opt => opt.setName("enabled").setDescription("True to greet new members, false to stop").setRequired(true)))
        .addSubcommand(sub => sub
        .setName("role")
        .setDescription("Give every new member a role when they join, or stop doing so.")
        .addRoleOption(opt => opt.setName("role").setDescription("Role to give (must be below Aegis's role)"))
        .addBooleanOption(opt => opt.setName("clear").setDescription("Stop giving an auto-role")))
        .setDefaultMemberPermissions(discord_js_1.PermissionFlagsBits.ManageGuild),
    guildOnly: true,
    noAutoDefer: true,
    // Used by subcommands, buttons or background work; requested on the invite, checked where used.
    featurePermissions: [discord_js_1.PermissionFlagsBits.ManageRoles],
    userPermissions: [discord_js_1.PermissionFlagsBits.ManageGuild],
    execute: async (interaction) => {
        const sub = interaction.options.getSubcommand();
        const guildId = interaction.guildId;
        try {
            if (sub === "status")
                return await showStatus(interaction);
            if (sub === "message")
                return await editMessage(interaction);
            if (sub === "role")
                return await setRole(interaction);
            if (sub === "channel") {
                const channel = interaction.options.getChannel("channel", true);
                const config = await (0, configuration_1.getGuildConfig)(guildId);
                const needs = [
                    [discord_js_1.PermissionFlagsBits.ViewChannel, "View Channel"],
                    [discord_js_1.PermissionFlagsBits.SendMessages, "Send Messages"],
                    ...(config.welcomeEmbed ? [[discord_js_1.PermissionFlagsBits.EmbedLinks, "Embed Links"]] : []),
                ];
                const problem = await (0, setupKit_1.botChannelProblem)(interaction.guild, channel, needs);
                if (problem)
                    return await (0, setupKit_1.replyError)(interaction, problem);
                await (0, configuration_1.updateGuildConfig)(guildId, { welcomeChannelId: channel.id, welcomeEnabled: true });
                await interaction.reply({
                    embeds: [
                        new discord_js_1.EmbedBuilder()
                            .setColor(0x57F287)
                            .setTitle("✅ Welcome Channel Set")
                            .setDescription(`Welcome messages will now be sent to <#${channel.id}>.\n\nWelcoming is now **enabled**.`)
                            .addFields({ name: "💡 Next Step", value: "Use `/welcome message` to customize the text, then `/welcome test` to try it.", inline: false })
                            .setTimestamp(),
                    ],
                    components: [(0, setupKit_1.dashboardRow)(guildId, PAGE)],
                    flags: discord_js_1.MessageFlags.Ephemeral,
                });
                return;
            }
            if (sub === "preview") {
                const config = await (0, configuration_1.getGuildConfig)(guildId);
                const embed = previewEmbed(config.welcomeMessage, interaction).addFields({ name: "📌 Channel", value: config.welcomeChannelId ? `<#${config.welcomeChannelId}>` : "❌ Not configured", inline: true }, { name: "🟢 Status", value: config.welcomeEnabled ? "Enabled" : "Disabled", inline: true });
                await interaction.reply({ embeds: [embed], flags: discord_js_1.MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
                return;
            }
            if (sub === "test") {
                await interaction.deferReply({ flags: discord_js_1.MessageFlags.Ephemeral });
                const member = await interaction.guild.members.fetch(interaction.user.id);
                const kind = interaction.options.getString("type") === "goodbye" ? "goodbye" : "welcome";
                await interaction.editReply({ content: await (0, welcomeTest_1.sendGreetingTest)(member, kind) });
                return;
            }
            if (sub === "toggle") {
                const enabled = interaction.options.getBoolean("enabled", true);
                const config = await (0, configuration_1.getGuildConfig)(guildId);
                if (enabled && !config.welcomeChannelId) {
                    return await (0, setupKit_1.replyError)(interaction, "❌ There's no welcome channel yet. Run `/welcome channel` to pick one; that turns welcoming on too.");
                }
                await (0, configuration_1.updateGuildConfig)(guildId, { welcomeEnabled: enabled });
                await interaction.reply({
                    embeds: [
                        new discord_js_1.EmbedBuilder()
                            .setColor(enabled ? 0x57F287 : 0xED4245)
                            .setTitle(enabled ? "✅ Welcome Messages Enabled" : "🔴 Welcome Messages Disabled")
                            .setDescription(enabled
                            ? `New members will now be greeted in <#${config.welcomeChannelId}>.`
                            : "New members will no longer receive a welcome message. Your channel and text are kept.")
                            .setTimestamp(),
                    ],
                    components: [(0, setupKit_1.dashboardRow)(guildId, PAGE)],
                    flags: discord_js_1.MessageFlags.Ephemeral,
                });
            }
        }
        catch (err) {
            logger_1.logger.error(`Failed to handle /welcome ${sub} for guild ${guildId}`, err);
            await (0, setupKit_1.replyError)(interaction, "❌ Couldn't update the welcome settings. Nothing was changed; try again in a moment.");
        }
    },
};
exports.default = exports.command;
