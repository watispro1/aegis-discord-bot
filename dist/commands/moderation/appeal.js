"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.command = void 0;
exports.generateAppealCode = generateAppealCode;
const moduleSwitches_1 = require("../../services/moduleSwitches");
const logger_1 = require("../../utils/logger");
const discord_js_1 = require("discord.js");
const idSuggestions_1 = require("../../utils/idSuggestions");
const modal_1 = require("../../utils/modal");
const mongo_1 = require("../../database/mongo");
const appeals_1 = require("../../services/appeals");
// Helpers
/** Generates a random alphanumeric appeal code, e.g. "AGS-K7X2". */
function generateAppealCode() {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    let code = "";
    for (let i = 0; i < 4; i++)
        code += chars[Math.floor(Math.random() * chars.length)];
    return `AGS-${code}`;
}
const STATUS_LABELS = appeals_1.APPEAL_STATUS_LABELS;
exports.command = {
    data: new discord_js_1.SlashCommandBuilder()
        .setName("appeal")
        .setDescription("Manage ban appeals. Banned users receive an appeal code via DM.")
        .addSubcommand(sub => sub.setName("list")
        .setDescription("View all pending ban appeals for this server")
        .addStringOption(o => o.setName("status")
        .setDescription("Filter by status (default: pending)")
        .addChoices({ name: "⏳ Pending", value: "pending" }, { name: "✅ Approved", value: "approved" }, { name: "❌ Denied", value: "denied" }, { name: "💤 Expired", value: "expired" }, { name: "📋 All", value: "all" })))
        .addSubcommand(sub => sub.setName("view")
        .setDescription("View a specific appeal by its code")
        .addStringOption(o => o.setName("code").setDescription("Appeal code (e.g. AGS-K7X2); start typing to pick one").setRequired(true).setMinLength(8).setMaxLength(8).setAutocomplete(true)))
        .addSubcommand(sub => sub.setName("review")
        .setDescription("Approve or deny a ban appeal by its code")
        .addStringOption(o => o.setName("code").setDescription("Pending appeal code (e.g. AGS-K7X2); start typing to pick one").setRequired(true).setMinLength(8).setMaxLength(8).setAutocomplete(true))
        .addStringOption(o => o.setName("decision")
        .setDescription("Approve or deny this appeal")
        .setRequired(true)
        .addChoices({ name: "✅ Approve — unban the member", value: "approved" }, { name: "❌ Deny — keep the ban", value: "denied" }))
        .addStringOption(o => o.setName("note").setDescription("Staff note shown to the appellant").setMaxLength(512)))
        .addSubcommand(sub => sub.setName("submit")
        .setDescription("Submit an appeal text for your pending ban appeal (use your appeal code)")
        .addStringOption(o => o.setName("code").setDescription("Your appeal code (e.g. AGS-K7X2)").setRequired(true).setMinLength(8).setMaxLength(8))),
    guildOnly: true,
    noAutoDefer: true,
    // Used by subcommands, buttons or background work; requested on the invite, checked where used.
    featurePermissions: [discord_js_1.PermissionFlagsBits.BanMembers],
    /** Appeal codes for staff on view/review (Ban Members only; never for /appeal submit). */
    autocomplete: async (interaction) => {
        const focused = interaction.options.getFocused(true);
        const sub = interaction.options.getSubcommand(false);
        if (focused.name !== "code" || !interaction.guildId || (sub !== "view" && sub !== "review")
            || !interaction.memberPermissions?.has(discord_js_1.PermissionFlagsBits.BanMembers)) {
            await interaction.respond([]).catch(() => null);
            return;
        }
        const filter = sub === "review" ? { guildId: interaction.guildId, status: "pending" } : { guildId: interaction.guildId };
        const rows = await mongo_1.BanAppealModel.find(filter).sort({ createdAt: -1 }).limit(100)
            .select("appealCode userId status banReason createdAt").lean().catch(() => []);
        await interaction.respond((0, idSuggestions_1.appealCodeSuggestions)(rows.map(r => ({ appealCode: r.appealCode, userId: r.userId, status: r.status ?? "pending", banReason: r.banReason, createdAt: new Date(r.createdAt) })), String(focused.value ?? ""), sub))
            .catch(() => null);
    },
    execute: async (interaction) => {
        const sub = interaction.options.getSubcommand();
        const guildId = interaction.guildId;
        // Enforce BanMembers permission on staff triage subcommands
        if (sub === "list" || sub === "view" || sub === "review") {
            if (!interaction.memberPermissions?.has(discord_js_1.PermissionFlagsBits.BanMembers)) {
                await interaction.reply({
                    content: "❌ You need the **Ban Members** permission to access ban appeal management.",
                    flags: discord_js_1.MessageFlags.Ephemeral,
                });
                return;
            }
        }
        // List
        if (sub === "list") {
            const statusFilter = interaction.options.getString("status") ?? "pending";
            await interaction.deferReply({ flags: discord_js_1.MessageFlags.Ephemeral });
            const query = statusFilter === "all" ? { guildId } : { guildId, status: statusFilter };
            const appeals = await mongo_1.BanAppealModel.find(query).sort({ createdAt: -1 }).limit(15).lean();
            if (appeals.length === 0) {
                await interaction.editReply(`📭 No ${statusFilter === "all" ? "" : statusFilter + " "}appeals found.`);
                return;
            }
            const lines = await Promise.all(appeals.map(async (a, idx) => {
                const s = STATUS_LABELS[a.status] ?? STATUS_LABELS.pending;
                let userTag = `<@${a.userId}>`;
                const cachedUser = interaction.client.users.cache.get(a.userId);
                if (cachedUser) {
                    userTag = cachedUser.tag;
                }
                else {
                    try {
                        const u = await interaction.client.users.fetch(a.userId);
                        userTag = u.tag;
                    }
                    catch { /* left Discord */ }
                }
                const date = `<t:${Math.floor(new Date(a.createdAt).getTime() / 1000)}:R>`;
                return `**${idx + 1}.** ${s.emoji} \`${a.appealCode}\` — **${userTag}** — ${date}`;
            }));
            const statusInfo = STATUS_LABELS[statusFilter] ?? { emoji: "📋", label: "All", color: 0x5865F2 };
            const embed = new discord_js_1.EmbedBuilder()
                .setColor(statusInfo.color)
                .setTitle(`${statusInfo.emoji} Ban Appeals — ${statusInfo.label}`)
                .setDescription(lines.join("\n"))
                .setFooter({ text: `Showing up to 15 most recent · Use /appeal view <code> for details` })
                .setTimestamp();
            await interaction.editReply({ embeds: [embed] });
        }
        // View
        else if (sub === "view") {
            const code = interaction.options.getString("code", true).toUpperCase();
            await interaction.deferReply({ flags: discord_js_1.MessageFlags.Ephemeral });
            const appeal = await mongo_1.BanAppealModel.findOne({ appealCode: code, guildId });
            if (!appeal) {
                await interaction.editReply(`❌ No appeal found with code \`${code}\` in this server.`);
                return;
            }
            const s = STATUS_LABELS[appeal.status] ?? STATUS_LABELS.pending;
            let userTag = `<@${appeal.userId}>`;
            let modTag = `<@${appeal.moderatorId}>`;
            const cachedAppellant = interaction.client.users.cache.get(appeal.userId);
            if (cachedAppellant) {
                userTag = cachedAppellant.tag;
            }
            else {
                try {
                    const u = await interaction.client.users.fetch(appeal.userId);
                    userTag = u.tag;
                }
                catch { /**/ }
            }
            const cachedMod = interaction.client.users.cache.get(appeal.moderatorId);
            if (cachedMod) {
                modTag = cachedMod.tag;
            }
            else {
                try {
                    const m = await interaction.client.users.fetch(appeal.moderatorId);
                    modTag = m.tag;
                }
                catch { /**/ }
            }
            const embed = new discord_js_1.EmbedBuilder()
                .setColor(s.color)
                .setTitle(`${s.emoji} Appeal \`${code}\` — ${s.label}`)
                .addFields({ name: "👤 Appellant", value: `${userTag} (<@${appeal.userId}>)`, inline: true }, { name: "🔨 Banned By", value: `${modTag}`, inline: true }, { name: "📅 Appeal Filed", value: `<t:${Math.floor(new Date(appeal.createdAt).getTime() / 1000)}:R>`, inline: true }, { name: "📋 Original Reason", value: appeal.banReason, inline: false }, { name: "📝 Appeal Text", value: appeal.appealText ?? "*Not yet submitted*", inline: false })
                .setTimestamp();
            if (appeal.reviewedAt) {
                embed.addFields({ name: "🧑‍⚖️ Reviewed By", value: `<@${appeal.reviewedBy}>`, inline: true }, { name: "📅 Reviewed", value: `<t:${Math.floor(new Date(appeal.reviewedAt).getTime() / 1000)}:R>`, inline: true }, { name: "💬 Staff Note", value: appeal.reviewNote ?? "None", inline: false });
            }
            await interaction.editReply({ embeds: [embed] });
        }
        // Review
        else if (sub === "review") {
            const code = interaction.options.getString("code", true).toUpperCase();
            const decision = interaction.options.getString("decision", true);
            const note = interaction.options.getString("note") ?? null;
            await interaction.deferReply({ flags: discord_js_1.MessageFlags.Ephemeral });
            const result = await (0, appeals_1.reviewBanAppeal)(interaction.client, guildId, code, decision, note, {
                id: interaction.user.id,
                tag: interaction.user.tag,
            });
            if (!result.ok) {
                await interaction.editReply(result.reason === "not_found"
                    ? `❌ No appeal found with code \`${code}\` in this server.`
                    : `❌ Appeal \`${code}\` is already **${result.status}** — cannot review again.`);
                return;
            }
            const s = STATUS_LABELS[decision];
            const unbanResult = result.unban === "done"
                ? "\n✅ The member has been **automatically unbanned**."
                : result.unban === "failed"
                    ? "\n⚠️ Could not automatically unban the user — they may need to be unbanned manually."
                    : "";
            await interaction.editReply({
                embeds: [
                    new discord_js_1.EmbedBuilder()
                        .setColor(s.color)
                        .setTitle(`${s.emoji} Appeal ${s.label}`)
                        .setDescription(`Appeal \`${code}\` has been marked as **${s.label}**.${unbanResult}`)
                        .addFields(note ? [{ name: "💬 Your Note", value: note, inline: false }] : [])
                        .setTimestamp(),
                ],
            });
        }
        // Submit
        else if (sub === "submit") {
            const code = interaction.options.getString("code", true).toUpperCase();
            // Match on the user only: they were banned, so this runs outside the guild.
            const appeal = await mongo_1.BanAppealModel.findOne({ appealCode: code, userId: interaction.user.id });
            if (!appeal) {
                await interaction.reply({
                    content: `❌ No appeal with code \`${code}\` was found for your account. Check the code in the DM Aegis sent when you were banned.`,
                    flags: discord_js_1.MessageFlags.Ephemeral,
                });
                return;
            }
            if (!(await (0, moduleSwitches_1.moduleEnabled)(String(appeal.guildId), "appeals"))) {
                await interaction.reply({ content: (0, moduleSwitches_1.moduleOffMessage)("appeals"), flags: discord_js_1.MessageFlags.Ephemeral });
                return;
            }
            if (appeal.status !== "pending") {
                await interaction.reply({
                    content: `❌ Appeal \`${code}\` is already **${appeal.status}** and can no longer be edited.`,
                    flags: discord_js_1.MessageFlags.Ephemeral,
                });
                return;
            }
            const modal = new discord_js_1.ModalBuilder()
                .setCustomId((0, modal_1.scopedModalId)(`appeal_modal_${code}`, interaction.id))
                .setTitle("Submit Your Ban Appeal");
            const appealInput = new discord_js_1.TextInputBuilder()
                .setCustomId("appeal_text")
                .setLabel("Why should your ban be lifted?")
                .setStyle(discord_js_1.TextInputStyle.Paragraph)
                .setPlaceholder("Explain what happened and why you believe the ban should be reconsidered...")
                .setMinLength(30)
                .setMaxLength(1000)
                .setRequired(true);
            if (appeal.appealText) {
                appealInput.setValue(appeal.appealText);
            }
            modal.addComponents(new discord_js_1.ActionRowBuilder().addComponents(appealInput));
            await interaction.showModal(modal);
            try {
                const modalSubmit = await interaction.awaitModalSubmit({
                    time: 5 * 60_000,
                    filter: (i) => i.customId === (0, modal_1.scopedModalId)(`appeal_modal_${code}`, interaction.id) && i.user.id === interaction.user.id,
                });
                const appealText = modalSubmit.fields.getTextInputValue("appeal_text").trim();
                // Staff may decide the appeal while the form is open; only a still-pending
                // appeal takes the new text (a plain save() edited decided appeals too).
                const saved = await mongo_1.BanAppealModel.updateOne({ _id: appeal._id, userId: interaction.user.id, status: "pending" }, { $set: { appealText } });
                if (saved.matchedCount === 0) {
                    await modalSubmit.reply({
                        content: `❌ Appeal \`${code}\` was decided while you were writing, so your text was not saved.`,
                        flags: discord_js_1.MessageFlags.Ephemeral,
                    });
                    return;
                }
                await modalSubmit.reply({
                    embeds: [
                        new discord_js_1.EmbedBuilder()
                            .setColor(0x57F287)
                            .setTitle("✅ Appeal Submitted")
                            .setDescription(`Your appeal (\`${code}\`) has been submitted for staff review.\n` +
                            `You will receive a DM when a decision is made.`)
                            .addFields({ name: "📝 Your Statement", value: appealText })
                            .setTimestamp(),
                    ],
                    flags: discord_js_1.MessageFlags.Ephemeral,
                });
            }
            catch (err) {
                // Closing the form or letting it time out is normal, not an error.
                if (err?.code === "InteractionCollectorError")
                    return;
                logger_1.logger.error("Appeal submission failed", err);
            }
        }
    },
};
exports.default = exports.command;
