"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.command = void 0;
const embedStyle_1 = require("../../utils/embedStyle");
const prompt_1 = require("./lib/prompt");
const discord_js_1 = require("discord.js");
const collectorGuard_1 = require("../../utils/collectorGuard");
const logger_1 = require("../../utils/logger");
const softFail_1 = require("../../utils/softFail");
const moderationPresets_1 = require("../../utils/moderationPresets");
const hierarchy_1 = require("../../permissions/hierarchy");
const logging_1 = require("../../services/logging");
const moderationCases_1 = require("../../services/moderationCases");
const modLogLinks_1 = require("../../services/modLogLinks");
const dmNotice_1 = require("../../services/dmNotice");
const logic_1 = require("./softban/logic");
exports.command = {
    data: new discord_js_1.SlashCommandBuilder()
        .setName("softban")
        .setDescription("Ban and immediately unban a member to clear their recent messages.")
        .addUserOption(opt => opt.setName("user").setDescription("The member to softban").setRequired(true))
        .addStringOption(opt => opt.setName("reason").setDescription("Reason (suggestions as you type)").setAutocomplete(true).setMaxLength(512).setRequired(false))
        .addIntegerOption(opt => opt.setName("delete_messages").setDescription(`Delete messages from this many days (${logic_1.SOFTBAN_MIN_DAYS}-${logic_1.SOFTBAN_MAX_DAYS}, default ${logic_1.SOFTBAN_DEFAULT_DAYS})`)
        .setMinValue(logic_1.SOFTBAN_MIN_DAYS).setMaxValue(logic_1.SOFTBAN_MAX_DAYS).setRequired(false))
        .addBooleanOption(opt => opt.setName("silent").setDescription("Don't DM the member about the softban (default: they get a DM)").setRequired(false))
        .setDefaultMemberPermissions(discord_js_1.PermissionFlagsBits.BanMembers),
    guildOnly: true,
    userPermissions: [discord_js_1.PermissionFlagsBits.BanMembers],
    botPermissions: [discord_js_1.PermissionFlagsBits.BanMembers],
    autocomplete: moderationPresets_1.handleReasonAutocomplete,
    execute: async (interaction) => {
        const guild = interaction.guild;
        const guildId = guild.id;
        const target = interaction.options.getUser("user", true);
        const reason = interaction.options.getString("reason")?.trim() || "No reason provided.";
        const silent = interaction.options.getBoolean("silent") ?? false;
        const deleteSeconds = (0, logic_1.softbanDeleteSeconds)(interaction.options.getInteger("delete_messages"));
        const deleteDays = deleteSeconds / 86_400;
        const banStatus = await (0, logic_1.lookupBanStatus)(() => guild.bans.fetch({ user: target.id, force: true }));
        const blocked = (0, logic_1.softbanBlock)({
            targetId: target.id,
            actorId: interaction.user.id,
            botId: interaction.client.user?.id ?? null,
            ownerId: guild.ownerId,
            banStatus,
        });
        if (blocked)
            return interaction.reply({ content: blocked, flags: discord_js_1.MessageFlags.Ephemeral });
        const checkHierarchy = async () => {
            const member = await guild.members.fetch(target.id).catch(() => null);
            if (!member)
                return null;
            const [modOk, botOk] = await Promise.all([
                (0, hierarchy_1.isRoleHierarchyValid)(interaction.client, guildId, interaction.user.id, target.id),
                (0, hierarchy_1.isBotHierarchyValid)(interaction.client, guildId, target.id),
            ]);
            if (!modOk)
                return "❌ You cannot softban this member: they have a higher or equal role.";
            if (!botOk)
                return "❌ I cannot softban this member: they are above my highest role.";
            return null;
        };
        const hierarchyError = await checkHierarchy();
        if (hierarchyError)
            return interaction.reply({ content: hierarchyError, flags: discord_js_1.MessageFlags.Ephemeral });
        const confirmEmbed = new discord_js_1.EmbedBuilder()
            .setColor(embedStyle_1.COLORS.caution)
            .setTitle("⚠️ Softban Confirmation")
            .setThumbnail(target.displayAvatarURL())
            .setDescription(`You are about to **softban** ${target.tag}: ban, then unban straight away. Their messages from the last ${deleteDays} day(s) are deleted and they can rejoin with an invite.`)
            .addFields({ name: "👤 User", value: `${target.tag} (<@${target.id}>)`, inline: false }, { name: "📝 Reason", value: reason, inline: false }, { name: "🗑️ Msg Deletion", value: `${deleteDays} day(s)`, inline: true }, { name: "🔕 Silent", value: silent ? "Yes, no DM" : "No", inline: true })
            .setFooter((0, embedStyle_1.confirmFooter)())
            .setTimestamp();
        const confirmRow = new discord_js_1.ActionRowBuilder().addComponents(new discord_js_1.ButtonBuilder().setCustomId("softban_confirm").setLabel("Confirm Softban").setStyle(discord_js_1.ButtonStyle.Danger).setEmoji("🧹"), new discord_js_1.ButtonBuilder().setCustomId("softban_cancel").setLabel("Cancel").setStyle(discord_js_1.ButtonStyle.Secondary).setEmoji("✖️"));
        const prompt = await (0, prompt_1.replyEphemeralPrompt)(interaction, { embeds: [confirmEmbed], components: [confirmRow] });
        const collector = prompt.createMessageComponentCollector({
            componentType: discord_js_1.ComponentType.Button,
            time: 30_000,
            filter: (i) => i.user.id === interaction.user.id,
            max: 1,
        });
        collector.on("collect", (i) => (0, collectorGuard_1.guardCollect)("softban", i, async () => {
            if (i.customId === "softban_cancel") {
                await i.update({ content: "❌ Softban cancelled.", embeds: [], components: [] }).catch(() => null);
                return;
            }
            await i.deferUpdate().catch(() => null);
            // Roles or bans can change during the confirmation: check again.
            const recheck = (0, logic_1.softbanRecheckBlock)(await (0, logic_1.lookupBanStatus)(() => guild.bans.fetch({ user: target.id, force: true })));
            const stillBlocked = recheck ?? await checkHierarchy();
            if (stillBlocked) {
                await i.editReply({ content: stillBlocked, embeds: [], components: [] }).catch(() => null);
                return;
            }
            const member = await guild.members.fetch(target.id).catch(() => null);
            let delivered = false;
            let notice = null;
            if (!silent && member) {
                const dmEmbed = new discord_js_1.EmbedBuilder()
                    .setColor(embedStyle_1.COLORS.caution)
                    .setTitle(`🧹 You have been softbanned from **${guild.name}**`)
                    .setDescription("Your recent messages were removed. You are not banned and can rejoin with an invite link.")
                    .addFields({ name: "📝 Reason", value: reason })
                    .setFooter((0, embedStyle_1.noticeFooter)())
                    .setTimestamp();
                notice = await target.send({ embeds: [dmEmbed] }).catch((0, softFail_1.softFail)(`Softban notice DM to ${target.id}`, "debug"));
                delivered = notice !== null;
            }
            const dm = (0, dmNotice_1.dmOutcome)(silent, delivered);
            try {
                await (0, dmNotice_1.actAfterNotice)(notice, () => guild.members.ban(target.id, { reason: (0, logic_1.softbanBanReason)(reason, interaction.user.tag), deleteMessageSeconds: deleteSeconds }));
            }
            catch (err) {
                logger_1.logger.error(`Softban: could not ban ${target.id} in ${guildId}`, err);
                await i.editReply({ content: "❌ Failed to softban the user. Check my permissions and role hierarchy.", embeds: [], components: [] }).catch(() => null);
                return;
            }
            // The unban half matters most: try twice before telling staff to do it by hand.
            let unbanned = false;
            for (let attempt = 0; attempt < 2 && !unbanned; attempt++) {
                unbanned = await guild.members.unban(target.id, (0, logic_1.softbanUnbanReason)(interaction.user.tag)).then(() => true, (err) => {
                    logger_1.logger.warn(`Softban: unban attempt ${attempt + 1} failed for ${target.id} in ${guildId}`, err);
                    return false;
                });
            }
            const caseId = await (0, moderationCases_1.addModerationCase)({
                guildId,
                userId: target.id,
                moderatorId: interaction.user.id,
                action: "softban",
                reason,
                details: `Deleted messages: ${deleteDays} day(s)${unbanned ? "" : " | Unban failed, still banned"}`,
                targetTag: target.tag,
                modTag: interaction.user.tag,
            });
            const unbanNote = unbanned ? "Lifted, they can rejoin" : "⚠️ Could not lift the ban. Run `/unban` for them.";
            const resultEmbed = new discord_js_1.EmbedBuilder()
                .setColor(unbanned ? embedStyle_1.COLORS.caution : embedStyle_1.COLORS.danger)
                .setTitle("🧹 Member Softbanned")
                .setThumbnail(target.displayAvatarURL())
                .addFields({ name: "👤 User", value: `${target.tag} (<@${target.id}>)`, inline: false }, { name: "📝 Reason", value: reason, inline: false }, { name: "🛡️ Moderator", value: interaction.user.tag, inline: true }, { name: "🗑️ Msg Deletion", value: `${deleteDays} day(s)`, inline: true }, { name: "🔕 DM Sent", value: !silent && !member ? "❌ No (not in the server)" : (0, dmNotice_1.dmSentLabel)(dm), inline: true }, { name: "🔓 Ban", value: unbanNote, inline: false })
                .setFooter((0, embedStyle_1.caseFooter)(caseId))
                .setTimestamp();
            await i.editReply({ content: null, embeds: [resultEmbed], components: caseId ? [(0, modLogLinks_1.caseActionsRow)(guildId, target.id, caseId)] : [] }).catch(() => null);
            await (0, logging_1.sendGuildLog)(interaction.client, guildId, {
                title: "🧹 Member Softbanned",
                color: unbanned ? embedStyle_1.COLORS.caution : embedStyle_1.COLORS.danger,
                description: `**User:** ${target.tag} (<@${target.id}>)\n**Reason:** ${reason}\n**Moderator:** ${interaction.user.tag}\n**Msg Deletion:** ${deleteDays}d\n**DM Sent:** ${member ? (0, dmNotice_1.dmSentText)(dm) : "No (not in the server)"}${unbanned ? "" : "\n**Warning:** the ban could not be lifted; they are still banned."}`,
            }, "modActions", caseId ? [(0, modLogLinks_1.modLogRow)(guildId, target.id, caseId)] : undefined);
        }));
        collector.on("end", async (_, endReason) => {
            if (endReason === "time") {
                await interaction.editReply({ content: "⏰ Softban confirmation timed out.", embeds: [], components: [] }).catch(() => null);
            }
        });
    },
};
exports.default = exports.command;
