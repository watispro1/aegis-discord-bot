"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.command = exports.ANNOUNCE_CHANNEL_TYPES = exports.ANNOUNCE_PREVIEW_IDLE_MS = void 0;
const channelAccess_1 = require("../../utils/channelAccess");
const collectorGuard_1 = require("../../utils/collectorGuard");
const discord_js_1 = require("discord.js");
const modal_1 = require("../../utils/modal");
const channels_1 = require("../../utils/channels");
const logging_1 = require("../../services/logging");
const logger_1 = require("../../utils/logger");
const inputChecks_1 = require("../shared/inputChecks");
const embedStyle_1 = require("../../utils/embedStyle");
/** How long the preview's buttons keep working after the last press. */
exports.ANNOUNCE_PREVIEW_IDLE_MS = 180_000;
/** Channel kinds an announcement can go to. */
exports.ANNOUNCE_CHANNEL_TYPES = [discord_js_1.ChannelType.GuildText, discord_js_1.ChannelType.GuildAnnouncement, discord_js_1.ChannelType.PublicThread, discord_js_1.ChannelType.AnnouncementThread];
// Color presets
const COLOR_CHOICES = [
    { name: "🔵 Aegis Blue", value: "0x3498DB" },
    { name: "🟢 Success Green", value: "0x57F287" },
    { name: "🔴 Alert Red", value: "0xED4245" },
    { name: "🟡 Warning Gold", value: "0xFEE75C" },
    { name: "🟠 Warm Orange", value: "0xE67E22" },
    { name: "🟣 Discord Blurple", value: "0x5865F2" },
    { name: "⚫ Midnight Black", value: "0x23272A" },
    { name: "⚪ Subtle Gray", value: "0x99AAB5" },
];
const PING_CHOICES = [
    { name: "None", value: "none" },
    { name: "@everyone", value: "everyone" },
    { name: "@here", value: "here" },
];
exports.command = {
    data: new discord_js_1.SlashCommandBuilder()
        .setName("announce")
        .setDescription("Preview, edit and send an announcement embed to a channel, with an optional ping.")
        .addChannelOption(opt => opt.setName("channel").setDescription("Channel to send the announcement to").addChannelTypes(...exports.ANNOUNCE_CHANNEL_TYPES).setRequired(true))
        .addStringOption(opt => opt.setName("message").setDescription("Announcement body text (use \\n for newlines)").setRequired(true).setMaxLength(2048))
        .addStringOption(opt => opt.setName("title").setDescription("Title for the embed header").setRequired(false).setMaxLength(256))
        .addStringOption(opt => opt
        .setName("color")
        .setDescription("Embed accent color (default: Aegis Blue)")
        .setRequired(false)
        .addChoices(...COLOR_CHOICES))
        .addStringOption(opt => opt
        .setName("ping")
        .setDescription("Optional notification ping (default: None)")
        .setRequired(false)
        .addChoices(...PING_CHOICES))
        .addStringOption(opt => opt.setName("image_url").setDescription("Optional image link (https://…) shown under the text").setMaxLength(512).setRequired(false))
        .addStringOption(opt => opt.setName("thumbnail_url").setDescription("Optional small image link (https://…) in the top-right corner").setMaxLength(512).setRequired(false))
        .addBooleanOption(opt => opt.setName("suppress_author").setDescription("Hide the server name/icon in the embed author (default: false)").setRequired(false))
        .addBooleanOption(opt => opt.setName("crosspost").setDescription("Auto-crosspost if the target is an Announcement channel (default: false)").setRequired(false))
        .setDefaultMemberPermissions(discord_js_1.PermissionFlagsBits.ManageMessages),
    guildOnly: true,
    userPermissions: [discord_js_1.PermissionFlagsBits.ManageMessages],
    botPermissions: [discord_js_1.PermissionFlagsBits.SendMessages, discord_js_1.PermissionFlagsBits.EmbedLinks],
    execute: async (interaction) => {
        const channel = interaction.options.getChannel("channel", true);
        const bodyRaw = interaction.options.getString("message", true);
        const title = interaction.options.getString("title") ?? "📢 Server Announcement";
        const colorHex = interaction.options.getString("color") ?? "0x3498DB";
        const pingChoice = interaction.options.getString("ping") ?? "none";
        const imageUrl = interaction.options.getString("image_url") ?? null;
        const thumbnailUrl = interaction.options.getString("thumbnail_url") ?? null;
        const suppressAuthor = interaction.options.getBoolean("suppress_author") ?? false;
        const crosspost = interaction.options.getBoolean("crosspost") ?? false;
        if (!(0, channels_1.isSendableChannel)(channel)) {
            return interaction.reply({ content: "❌ Pick a text or announcement channel (or a thread) I can post in.", flags: discord_js_1.MessageFlags.Ephemeral });
        }
        // Bad links used to fail only when sending, as a generic error.
        const image = (0, inputChecks_1.checkLink)(imageUrl, "image link");
        if (!image.ok)
            return interaction.reply({ content: `❌ ${image.error}`, flags: discord_js_1.MessageFlags.Ephemeral });
        const thumbnail = (0, inputChecks_1.checkLink)(thumbnailUrl, "thumbnail link");
        if (!thumbnail.ok)
            return interaction.reply({ content: `❌ ${thumbnail.error}`, flags: discord_js_1.MessageFlags.Ephemeral });
        if (!bodyRaw.trim())
            return interaction.reply({ content: "❌ The announcement text can't be empty.", flags: discord_js_1.MessageFlags.Ephemeral });
        // The announcer must be able to post there (and ping everyone, if asked) themselves.
        const refusal = (0, channelAccess_1.postRefusal)(await (0, channelAccess_1.memberPermsIn)(interaction, channel.id), channel.id, { pingEveryone: pingChoice === "everyone" || pingChoice === "here" });
        if (refusal)
            return interaction.reply({ content: `❌ ${refusal}`, flags: discord_js_1.MessageFlags.Ephemeral });
        const me = interaction.guild?.members.me;
        if (me && "permissionsFor" in channel) {
            const perms = channel.permissionsFor(me);
            const needed = [
                [discord_js_1.PermissionFlagsBits.ViewChannel, "View Channel"],
                [channel.isThread() ? discord_js_1.PermissionFlagsBits.SendMessagesInThreads : discord_js_1.PermissionFlagsBits.SendMessages, channel.isThread() ? "Send Messages in Threads" : "Send Messages"],
                [discord_js_1.PermissionFlagsBits.EmbedLinks, "Embed Links"],
                ...(pingChoice !== "none" ? [[discord_js_1.PermissionFlagsBits.MentionEveryone, "Mention @everyone"]] : []),
            ];
            const lacking = perms ? needed.filter(([flag]) => !perms.has(flag)).map(([, label]) => `**${label}**`) : [];
            if (lacking.length) {
                return interaction.reply({ content: `❌ I need ${lacking.join(", ")} in <#${channel.id}> to post this announcement.`, flags: discord_js_1.MessageFlags.Ephemeral });
            }
        }
        const body = (0, inputChecks_1.expandNewlines)(bodyRaw);
        const tooLong = (0, inputChecks_1.embedTextProblem)({ title, description: body, footer: `Announced by ${interaction.user.tag}`, author: interaction.guild?.name });
        if (tooLong)
            return interaction.reply({ content: `❌ ${tooLong}`, flags: discord_js_1.MessageFlags.Ephemeral });
        const color = parseInt(colorHex, 16);
        const embed = new discord_js_1.EmbedBuilder()
            .setColor(color)
            .setTitle(title)
            .setDescription(body)
            .setFooter({ text: `Announced by ${interaction.user.tag}` })
            .setTimestamp();
        if (!suppressAuthor) {
            embed.setAuthor({
                name: interaction.guild?.name ?? "Announcement",
                iconURL: interaction.guild?.iconURL() ?? undefined,
            });
        }
        if (image.value)
            embed.setImage(image.value);
        if (thumbnail.value)
            embed.setThumbnail(thumbnail.value);
        let pingContent = "";
        if (pingChoice === "everyone")
            pingContent = "@everyone";
        if (pingChoice === "here")
            pingContent = "@here";
        const previewRow = new discord_js_1.ActionRowBuilder().addComponents(new discord_js_1.ButtonBuilder()
            .setCustomId("ann_send")
            .setLabel("Send Announcement")
            .setStyle(discord_js_1.ButtonStyle.Primary)
            .setEmoji("📢"), new discord_js_1.ButtonBuilder()
            .setCustomId("ann_edit")
            .setLabel("Edit Message")
            .setStyle(discord_js_1.ButtonStyle.Secondary)
            .setEmoji("✏️"), new discord_js_1.ButtonBuilder()
            .setCustomId("ann_cancel")
            .setLabel("Cancel")
            .setStyle(discord_js_1.ButtonStyle.Danger)
            .setEmoji("✖️"));
        const previewEmbed = new discord_js_1.EmbedBuilder()
            .setColor(0x5865F2)
            .setTitle("📋 Announcement Preview")
            .setDescription(`> This is how your announcement will look in <#${channel.id}>.\n\nPlease review the embed below before sending.`)
            .addFields({ name: "📌 Channel", value: `<#${channel.id}>`, inline: true }, { name: "🔔 Ping", value: pingChoice === "none" ? "None" : `@${pingChoice}`, inline: true }, { name: "↩️ Crosspost", value: crosspost ? "Yes" : "No", inline: true })
            .setFooter((0, embedStyle_1.footer)(`Preview closes after ${exports.ANNOUNCE_PREVIEW_IDLE_MS / 60_000} minutes without a press.`));
        await interaction.reply({
            content: "**📋 Announcement Preview** — review before sending:",
            embeds: [previewEmbed, embed],
            components: [previewRow],
            flags: discord_js_1.MessageFlags.Ephemeral,
        });
        let currentBody = body;
        let currentEmbed = embed;
        const collector = (await interaction.fetchReply()).createMessageComponentCollector({
            componentType: discord_js_1.ComponentType.Button,
            idle: exports.ANNOUNCE_PREVIEW_IDLE_MS,
            filter: (i) => i.user.id === interaction.user.id,
        });
        let isSending = false;
        collector.on("collect", (i) => (0, collectorGuard_1.guardCollect)("announce", i, async () => {
            if (i.customId === "ann_cancel") {
                collector.stop();
                await i.update({ content: "❌ Announcement cancelled.", embeds: [], components: [] });
                return;
            }
            if (i.customId === "ann_edit") {
                const modal = new discord_js_1.ModalBuilder()
                    .setCustomId((0, modal_1.scopedModalId)("ann_edit_modal", i.id))
                    .setTitle("Edit Announcement");
                const titleInput = new discord_js_1.TextInputBuilder()
                    .setCustomId("ann_title_input")
                    .setLabel("Embed Title")
                    .setStyle(discord_js_1.TextInputStyle.Short)
                    .setMaxLength(256)
                    .setRequired(true)
                    .setValue(currentEmbed.data.title ?? title);
                const bodyInput = new discord_js_1.TextInputBuilder()
                    .setCustomId("ann_body_input")
                    .setLabel("Announcement Body")
                    .setStyle(discord_js_1.TextInputStyle.Paragraph)
                    .setMaxLength(2048)
                    .setRequired(true)
                    .setValue(currentBody);
                modal.addComponents(new discord_js_1.ActionRowBuilder().addComponents(titleInput), new discord_js_1.ActionRowBuilder().addComponents(bodyInput));
                await i.showModal(modal);
                // Typing in the modal doesn't count as a press; keep the preview open meanwhile.
                collector.resetTimer({ idle: exports.ANNOUNCE_PREVIEW_IDLE_MS + 120_000 });
                const resp = await i.awaitModalSubmit({ time: 120_000, filter: m => m.user.id === interaction.user.id && m.customId === (0, modal_1.scopedModalId)("ann_edit_modal", i.id) }).catch(() => null);
                if (resp) {
                    const newTitle = resp.fields.getTextInputValue("ann_title_input");
                    const newBody = (0, inputChecks_1.expandNewlines)(resp.fields.getTextInputValue("ann_body_input"));
                    currentBody = newBody;
                    currentEmbed = discord_js_1.EmbedBuilder.from(currentEmbed).setTitle(newTitle).setDescription(newBody);
                    await resp.deferUpdate();
                    await interaction.editReply({ embeds: [previewEmbed, currentEmbed], components: [previewRow] });
                }
                return;
            }
            if (i.customId === "ann_send") {
                if (isSending)
                    return;
                isSending = true;
                collector.stop("sent");
                await i.update({ content: "⏳ Sending announcement...", components: [] });
                try {
                    const sent = await channel.send({
                        content: pingContent || undefined,
                        embeds: [currentEmbed],
                        // The client default blocks @everyone/@here; this announcement asked for it.
                        allowedMentions: { parse: pingContent ? ["everyone"] : [] },
                    });
                    // Publish to followers in announcement channels
                    let crossposted = null;
                    if (crosspost) {
                        crossposted = channel.type === discord_js_1.ChannelType.GuildAnnouncement && "crosspost" in sent && typeof sent.crosspost === "function"
                            ? await sent.crosspost().then(() => true, () => false)
                            : false;
                    }
                    await interaction.editReply({
                        content: `✅ Announcement sent to <#${channel.id}>.` + (crossposted === false
                            ? "\n⚠️ It wasn't published to following servers: that only works in an announcement channel, and Discord limits how often a channel can publish (10 per hour)."
                            : crossposted ? " Published to following servers too." : ""),
                        embeds: [],
                        components: [new discord_js_1.ActionRowBuilder().addComponents(new discord_js_1.ButtonBuilder().setLabel("Jump to announcement").setStyle(discord_js_1.ButtonStyle.Link).setURL(sent.url).setEmoji("🔗"))],
                    });
                    await (0, logging_1.sendGuildLog)(interaction.client, interaction.guildId, {
                        title: "📢 Announcement Sent",
                        color: 0x3498DB,
                        description: `**Channel:** <#${channel.id}>\n**Title:** ${currentEmbed.data.title}\n**Ping:** ${pingChoice}\n**Announcer:** ${interaction.user.tag}`,
                    });
                }
                catch (err) {
                    logger_1.logger.error("Failed to send announcement", err);
                    await interaction.editReply({ content: "❌ Failed to send. Check my permissions.", embeds: [], components: [] });
                }
            }
        }));
        collector.on("end", async (_, reason) => {
            if (reason === "time" || reason === "idle") {
                await interaction.editReply({ content: "⏰ Preview expired.", embeds: [], components: [] }).catch(() => null);
            }
        });
    },
};
exports.default = exports.command;
