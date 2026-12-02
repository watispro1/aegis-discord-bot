"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.command = void 0;
const embedStyle_1 = require("../../utils/embedStyle");
const collectorGuard_1 = require("../../utils/collectorGuard");
const logger_1 = require("../../utils/logger");
const discord_js_1 = require("discord.js");
const unban_1 = require("../../services/unban");
const bannedUsers_1 = require("./lib/bannedUsers");
const prompt_1 = require("./lib/prompt");
const presets_1 = require("./lib/presets");
const modLogLinks_1 = require("../../services/modLogLinks");
const safeText_1 = require("../../utils/safeText");
exports.command = {
    data: new discord_js_1.SlashCommandBuilder()
        .setName("unban")
        .setDescription("Lift a ban: pick the banned user, review why they were banned, then confirm.")
        .addStringOption(opt => opt.setName("user_id").setMaxLength(100).setDescription("The banned user: start typing a name or paste their ID").setRequired(true).setAutocomplete(true))
        .addStringOption(opt => opt.setName("reason").setDescription("Reason for the unban (suggestions as you type)").setMaxLength(512).setRequired(false).setAutocomplete(true))
        .setDefaultMemberPermissions(discord_js_1.PermissionFlagsBits.BanMembers),
    guildOnly: true,
    userPermissions: [discord_js_1.PermissionFlagsBits.BanMembers],
    botPermissions: [discord_js_1.PermissionFlagsBits.BanMembers],
    autocomplete: async (interaction) => {
        const focused = interaction.options.getFocused(true);
        if (focused.name === "user_id")
            return (0, bannedUsers_1.respondBannedUsers)(interaction);
        await interaction.respond(focused.name === "reason" ? (0, presets_1.presetSuggestions)(String(focused.value ?? ""), presets_1.UNBAN_REASON_PRESETS) : []);
    },
    execute: async (interaction) => {
        const rawUserId = interaction.options.getString("user_id", true).trim();
        const userId = rawUserId.replace(/[<@!>]/g, "").trim();
        const reason = interaction.options.getString("reason")?.trim() || "No reason provided.";
        const guildId = interaction.guildId;
        if (!/^\d{17,20}$/.test(userId)) {
            return interaction.reply({ content: "❌ That doesn't look like a user ID. Pick the user from the list as you type, or paste their ID (17–20 digits).", flags: discord_js_1.MessageFlags.Ephemeral });
        }
        await interaction.deferReply({ flags: discord_js_1.MessageFlags.Ephemeral });
        try {
            const ban = await interaction.guild.bans.fetch(userId).catch(() => null);
            if (!ban) {
                await interaction.editReply({
                    embeds: [
                        new discord_js_1.EmbedBuilder()
                            .setColor(embedStyle_1.COLORS.warn)
                            .setTitle("⚠️ User Not Banned")
                            .setDescription(`No active ban found for user ID \`${userId}\`.`)
                            .addFields({ name: "💡 Tip", value: "The user may have already been unbanned or was never banned.", inline: false })
                            .setTimestamp(),
                    ],
                });
                return;
            }
            // Temporary bans carry a "[temp:ref]" marker for the timed unban; moderators don't need to see it.
            const banReason = (0, safeText_1.truncate)((0, prompt_1.stripTempBanMarker)(ban.reason) || "No reason recorded.", 1024);
            const confirmEmbed = new discord_js_1.EmbedBuilder()
                .setColor(embedStyle_1.COLORS.ok)
                .setTitle("🔓 Unban Confirmation")
                .setThumbnail(ban.user.displayAvatarURL())
                .setDescription(`You are about to **unban** ${ban.user.tag}.\n\nThe user will **not** receive an automatic invite — you will need to send one manually if desired.`)
                .addFields({ name: "👤 User", value: `${ban.user.tag} (\`${ban.user.id}\`)`, inline: false }, { name: "📋 Ban Reason", value: banReason, inline: false }, { name: "📝 Unban Reason", value: reason, inline: false }, { name: "🛡️ Moderator", value: interaction.user.tag, inline: true })
                .setFooter((0, embedStyle_1.confirmFooter)())
                .setTimestamp();
            const confirmRow = new discord_js_1.ActionRowBuilder().addComponents(new discord_js_1.ButtonBuilder()
                .setCustomId("unban_confirm")
                .setLabel("Confirm Unban")
                .setStyle(discord_js_1.ButtonStyle.Success)
                .setEmoji("🔓"), new discord_js_1.ButtonBuilder()
                .setCustomId("unban_cancel")
                .setLabel("Cancel")
                .setStyle(discord_js_1.ButtonStyle.Secondary)
                .setEmoji("✖️"));
            const sent = await interaction.editReply({ embeds: [confirmEmbed], components: [confirmRow] });
            const collector = sent.createMessageComponentCollector({
                componentType: discord_js_1.ComponentType.Button,
                time: 30_000,
                filter: (i) => i.user.id === interaction.user.id,
                max: 1,
            });
            collector.on("collect", (i) => (0, collectorGuard_1.guardCollect)("unban", i, async () => {
                if (i.customId === "unban_cancel") {
                    await i.update({ content: "❌ Unban cancelled.", embeds: [], components: [] });
                    return;
                }
                await i.deferUpdate();
                const result = await (0, unban_1.unbanMember)(interaction.guild, userId, { id: interaction.user.id, tag: interaction.user.tag }, reason);
                (0, bannedUsers_1.forgetBanList)(guildId);
                if (!result.ok) {
                    await i.editReply({
                        content: result.reason === "not_banned" ? "⚠️ That user is no longer banned." : "❌ Failed to unban the user. Check my permissions.",
                        embeds: [],
                        components: [],
                    });
                    return;
                }
                const resultEmbed = new discord_js_1.EmbedBuilder()
                    .setColor(embedStyle_1.COLORS.ok)
                    .setTitle("🔓 User Unbanned")
                    .setThumbnail(ban.user.displayAvatarURL())
                    .addFields({ name: "👤 User", value: `${ban.user.tag} (<@${userId}>)`, inline: false }, { name: "📋 Was Banned For", value: banReason.slice(0, 512), inline: false }, { name: "📝 Unban Reason", value: reason, inline: false }, { name: "🛡️ Unbanned By", value: interaction.user.tag, inline: true })
                    .setTimestamp();
                resultEmbed.setFooter((0, embedStyle_1.caseFooter)(result.caseId));
                await i.editReply({ content: null, embeds: [resultEmbed], components: result.caseId ? [(0, modLogLinks_1.caseActionsRow)(guildId, userId, result.caseId)] : [] });
            }));
            collector.on("end", async (_, stopReason) => {
                if (stopReason === "time") {
                    await interaction.editReply({ content: "⏰ Unban confirmation timed out.", embeds: [], components: [] }).catch(() => null);
                }
            });
        }
        catch (err) {
            logger_1.logger.error(`Failed to lookup ban for ${userId} in guild ${guildId}`, err);
            await interaction.editReply("❌ Failed to look up the ban. Ensure the ID is correct and I have Ban Members permission.");
        }
    },
};
exports.default = exports.command;
