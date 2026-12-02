"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.noteView = noteView;
exports.noteClear = noteClear;
/** The longer /note subcommands: the paged view and clear-all with confirmation. */
const collectorGuard_1 = require("../../../utils/collectorGuard");
const logger_1 = require("../../../utils/logger");
const discord_js_1 = require("discord.js");
const mongo_1 = require("../../../database/mongo");
const logic_1 = require("./logic");
async function noteView(interaction, guildId) {
    const target = interaction.options.getUser("user", true);
    await interaction.deferReply({ flags: discord_js_1.MessageFlags.Ephemeral });
    try {
        let notes = await mongo_1.StaffNoteModel.find({ guildId, userId: target.id }).sort({ createdAt: -1 });
        let page = 0;
        const totalPages = () => Math.max(1, Math.ceil(notes.length / logic_1.PAGE_SIZE));
        const buildEmbed = () => {
            const start = page * logic_1.PAGE_SIZE;
            const pageNotes = notes.slice(start, start + logic_1.PAGE_SIZE);
            const embed = new discord_js_1.EmbedBuilder()
                .setColor(notes.length ? 0x5865F2 : 0x57F287)
                .setTitle(`📝 Staff Notes — ${target.tag}`)
                .setThumbnail(target.displayAvatarURL())
                .setTimestamp();
            if (notes.length === 0) {
                embed.setDescription("✅ No staff notes on record for this member.");
                embed.setFooter({ text: "Notes are staff-only and never visible to members." });
                return embed;
            }
            for (const n of pageNotes) {
                const ts = Math.floor(new Date(n.createdAt).getTime() / 1000);
                embed.addFields({
                    name: `🆔 \`${String(n._id).slice(-8).toUpperCase()}\` · <t:${ts}:f> · by <@${n.moderatorId}>`,
                    value: n.note.slice(0, 1024),
                });
            }
            embed.setFooter({
                text: `${notes.length} note(s) total · Page ${page + 1}/${totalPages()} · Notes are staff-only`,
            });
            return embed;
        };
        const buildButtons = () => {
            const start = page * logic_1.PAGE_SIZE;
            const pageNotes = notes.slice(start, start + logic_1.PAGE_SIZE);
            const navRow = new discord_js_1.ActionRowBuilder().addComponents(new discord_js_1.ButtonBuilder()
                .setCustomId("note_prev")
                .setLabel("Previous")
                .setStyle(discord_js_1.ButtonStyle.Secondary)
                .setEmoji("◀️")
                .setDisabled(page === 0), new discord_js_1.ButtonBuilder()
                .setCustomId("note_next")
                .setLabel("Next")
                .setStyle(discord_js_1.ButtonStyle.Secondary)
                .setEmoji("▶️")
                .setDisabled(page >= totalPages() - 1), new discord_js_1.ButtonBuilder()
                .setCustomId("note_refresh")
                .setLabel("Refresh")
                .setStyle(discord_js_1.ButtonStyle.Secondary)
                .setEmoji("🔄"));
            const rows = [navRow];
            // Quick-delete buttons for notes on this page (max 4 to fit in a row)
            if (pageNotes.length > 0) {
                const deleteRow = new discord_js_1.ActionRowBuilder().addComponents(...pageNotes.slice(0, 4).map((n, idx) => new discord_js_1.ButtonBuilder()
                    .setCustomId(`note_del_${String(n._id)}`)
                    .setLabel(`Delete Note ${start + idx + 1}`)
                    .setStyle(discord_js_1.ButtonStyle.Danger)
                    .setEmoji("🗑️")));
                rows.push(deleteRow);
            }
            return rows;
        };
        const sent = await interaction.editReply({
            embeds: [buildEmbed()],
            components: notes.length > 0 ? buildButtons() : [],
        });
        if (notes.length === 0)
            return;
        const collector = sent.createMessageComponentCollector({
            componentType: discord_js_1.ComponentType.Button,
            time: 120_000,
            filter: (i) => i.user.id === interaction.user.id,
        });
        collector.on("collect", (i) => (0, collectorGuard_1.guardCollect)("note", i, async () => {
            try {
                await i.deferUpdate().catch(() => null);
                if (i.customId === "note_prev") {
                    page = Math.max(0, page - 1);
                }
                else if (i.customId === "note_next") {
                    page = Math.min(totalPages() - 1, page + 1);
                }
                else if (i.customId === "note_refresh") {
                    notes = await mongo_1.StaffNoteModel.find({ guildId, userId: target.id }).sort({ createdAt: -1 });
                    page = 0;
                }
                else if (i.customId.startsWith("note_del_")) {
                    const noteId = i.customId.replace("note_del_", "");
                    const deleted = await mongo_1.StaffNoteModel.findOneAndDelete({ _id: noteId, guildId }).catch(() => null);
                    if (deleted) {
                        notes = await mongo_1.StaffNoteModel.find({ guildId, userId: target.id }).sort({ createdAt: -1 });
                        if (page >= totalPages())
                            page = Math.max(0, totalPages() - 1);
                        await i.followUp({ content: `✅ Note deleted.`, flags: discord_js_1.MessageFlags.Ephemeral }).catch(() => null);
                    }
                    else {
                        await i.followUp({ content: "❌ Note not found — it may have already been deleted.", flags: discord_js_1.MessageFlags.Ephemeral }).catch(() => null);
                    }
                }
                await i.editReply({
                    embeds: [buildEmbed()],
                    components: notes.length > 0 ? buildButtons() : [],
                }).catch(() => null);
            }
            catch (btnErr) {
                logger_1.logger.warn("Error handling note button interaction", btnErr);
            }
        }));
        collector.on("end", async () => {
            await interaction.editReply({ components: [] }).catch(() => null);
        });
    }
    catch (err) {
        logger_1.logger.error(`Failed to view notes for user ${target.id} in guild ${guildId}`, err);
        await interaction.editReply("❌ Failed to retrieve notes. Please try again.");
    }
    return;
}
async function noteClear(interaction, guildId) {
    if (!interaction.memberPermissions?.has(discord_js_1.PermissionFlagsBits.ManageGuild)) {
        return interaction.reply({ content: "❌ Clearing all notes requires **Manage Server** permission.", flags: discord_js_1.MessageFlags.Ephemeral });
    }
    const target = interaction.options.getUser("user", true);
    await interaction.deferReply({ flags: discord_js_1.MessageFlags.Ephemeral });
    try {
        const count = await mongo_1.StaffNoteModel.countDocuments({ guildId, userId: target.id });
        if (count === 0) {
            await interaction.editReply(`📝 **${target.tag}** has no notes to clear.`);
            return;
        }
        const confirmEmbed = new discord_js_1.EmbedBuilder()
            .setColor(0xED4245)
            .setTitle("⚠️ Clear All Notes")
            .setDescription(`This will permanently delete all **${count}** staff note(s) for ${target.tag}. This cannot be undone.`)
            .addFields({ name: "👤 Member", value: `${target.tag} (<@${target.id}>)`, inline: true })
            .setTimestamp();
        const confirmRow = new discord_js_1.ActionRowBuilder().addComponents(new discord_js_1.ButtonBuilder()
            .setCustomId("note_clear_confirm")
            .setLabel(`Clear ${count} note(s)`)
            .setStyle(discord_js_1.ButtonStyle.Danger)
            .setEmoji("🗑️"), new discord_js_1.ButtonBuilder()
            .setCustomId("note_clear_cancel")
            .setLabel("Cancel")
            .setStyle(discord_js_1.ButtonStyle.Secondary)
            .setEmoji("✖️"));
        const prompt = await interaction.editReply({ embeds: [confirmEmbed], components: [confirmRow] });
        const collector = prompt.createMessageComponentCollector({
            componentType: discord_js_1.ComponentType.Button,
            time: 30_000,
            filter: (i) => i.user.id === interaction.user.id,
            max: 1,
        });
        collector.on("collect", (i) => (0, collectorGuard_1.guardCollect)("note", i, async () => {
            try {
                if (i.customId === "note_clear_cancel") {
                    await i.update({ content: "❌ Clear cancelled.", embeds: [], components: [] }).catch(() => null);
                    return;
                }
                await i.deferUpdate().catch(() => null);
                const result = await mongo_1.StaffNoteModel.deleteMany({ guildId, userId: target.id });
                await i.editReply({
                    content: null,
                    embeds: [
                        new discord_js_1.EmbedBuilder()
                            .setColor(0x57F287)
                            .setTitle("🗑️ Notes Cleared")
                            .addFields({ name: "👤 Member", value: `${target.tag} (<@${target.id}>)`, inline: true }, { name: "🗑️ Deleted", value: `**${result.deletedCount}** note(s)`, inline: true }, { name: "🛡️ By", value: `<@${interaction.user.id}>`, inline: true })
                            .setTimestamp(),
                    ],
                    components: [],
                }).catch(() => null);
            }
            catch (clearErr) {
                logger_1.logger.warn("Error clearing notes", clearErr);
            }
        }));
        collector.on("end", async (_, stopReason) => {
            if (stopReason === "time") {
                await interaction.editReply({ content: "⏰ Confirmation timed out.", embeds: [], components: [] }).catch(() => null);
            }
        });
    }
    catch (err) {
        logger_1.logger.error(`Failed to clear notes for user in guild ${guildId}`, err);
        await interaction.editReply("❌ Failed to clear notes. Please try again.");
    }
}
