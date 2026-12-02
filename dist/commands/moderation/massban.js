"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.command = void 0;
const moderationPresets_1 = require("../../utils/moderationPresets");
/**
 * /massban: ban up to 50 pasted user IDs at once (raid clean-up), with the
 * same hierarchy rules as /ban, a confirmation step, one case per ban and a
 * single mod-log entry. Members get no DM and no appeal code.
 */
const discord_js_1 = require("discord.js");
const confirmation_1 = require("../../utils/confirmation");
const safeText_1 = require("../../utils/safeText");
const moderationCases_1 = require("../../services/moderationCases");
const logging_1 = require("../../services/logging");
const massBan_1 = require("../../services/massBan");
const logger_1 = require("../../utils/logger");
/** Progress is edited into the reply every this many bans. */
const PROGRESS_EVERY = 10;
async function buildPlan(guild, actorId, ids) {
    const me = guild.members.me ?? await guild.members.fetchMe().catch(() => null);
    const actor = await guild.members.fetch(actorId).catch(() => null);
    if (!me || !actor)
        return null;
    // One gateway request for every ID; IDs not in the server are just missing.
    const members = await guild.members.fetch({ user: [...ids], time: 15_000 }).catch(() => null);
    if (!members)
        return null;
    const memberTops = new Map();
    for (const [id, m] of members)
        memberTops.set(id, m.roles.highest.position);
    // Only people outside the server can already be banned; check just those.
    const alreadyBanned = new Set();
    const outside = ids.filter(id => !memberTops.has(id));
    for (let i = 0; i < outside.length; i += 5) {
        const chunk = outside.slice(i, i + 5);
        const bans = await Promise.all(chunk.map(id => guild.bans.fetch({ user: id, force: true }).catch(() => null)));
        bans.forEach((ban, n) => { if (ban)
            alreadyBanned.add(chunk[n]); });
    }
    return (0, massBan_1.planMassBan)(ids, {
        actorId,
        botId: me.id,
        ownerId: guild.ownerId,
        actorTop: actor.roles.highest.position,
        botTop: me.roles.highest.position,
        memberTops,
        alreadyBanned,
    });
}
exports.command = {
    data: new discord_js_1.SlashCommandBuilder()
        .setName("massban")
        .setDescription(`Ban up to ${massBan_1.MASS_BAN_MAX} users by ID at once (raid clean-up), with confirmation.`)
        .setDMPermission(false)
        .addStringOption(opt => opt.setName("user_ids").setDescription("User IDs or mentions, separated by spaces, commas or new lines").setRequired(true).setMaxLength(2000))
        .addStringOption(opt => opt.setName("reason").setDescription("Reason recorded on every case and in the audit log (suggestions as you type)").setRequired(true).setMaxLength(400).setAutocomplete(true))
        .addIntegerOption(opt => opt.setName("delete_messages").setDescription("Delete their messages from this many days (0–7, default 1)").setMinValue(0).setMaxValue(7))
        .setDefaultMemberPermissions(discord_js_1.PermissionFlagsBits.BanMembers),
    guildOnly: true,
    userPermissions: [discord_js_1.PermissionFlagsBits.BanMembers],
    botPermissions: [discord_js_1.PermissionFlagsBits.BanMembers],
    // A run can issue 50 bans; one at a time per moderator is plenty.
    cooldownMs: 30_000,
    // Same reason suggestions as /ban (Raiding, Spam…), plus whatever is typed.
    autocomplete: moderationPresets_1.handleReasonAutocomplete,
    async execute(interaction) {
        const guild = interaction.guild;
        if (!guild)
            return;
        const parsed = (0, massBan_1.parseUserIds)(interaction.options.getString("user_ids", true));
        const reason = interaction.options.getString("reason", true).trim() || "No reason provided";
        const deleteDays = interaction.options.getInteger("delete_messages") ?? 1;
        if (parsed.ids.length === 0) {
            await interaction.reply({ content: "❌ No user IDs found. Paste IDs (17–20 digits) or mentions, separated by spaces, commas or new lines. Turn on Developer Mode to copy IDs (User Settings → Advanced).", flags: discord_js_1.MessageFlags.Ephemeral });
            return;
        }
        await interaction.deferReply({ flags: discord_js_1.MessageFlags.Ephemeral });
        const plan = await buildPlan(guild, interaction.user.id, parsed.ids);
        if (!plan) {
            await interaction.editReply("❌ I couldn't look up the members right now (Discord didn't answer). Nothing was done; try again in a minute.");
            return;
        }
        const capNote = parsed.overCap ? `${parsed.overCap} ID(s) past the first ${massBan_1.MASS_BAN_MAX} were left out; run it again for those.` : "";
        const skipNote = (0, massBan_1.summarizeSkips)(plan.skipped);
        if (plan.ban.length === 0) {
            await interaction.editReply(["❌ Nobody to ban.", skipNote, capNote].filter(Boolean).join("\n"));
            return;
        }
        const answer = await (0, confirmation_1.requestConfirmation)(interaction, {
            embeds: [
                new discord_js_1.EmbedBuilder()
                    .setColor(0xED4245)
                    .setTitle(`🔨 Ban ${plan.ban.length} user${plan.ban.length === 1 ? "" : "s"}?`)
                    .setDescription("They get no DM and no appeal code. Each ban gets its own case. Undo them one at a time with `/unban`.")
                    .addFields({ name: "Reason", value: (0, safeText_1.truncate)(reason, 1024) }, { name: "Will be banned", value: (0, massBan_1.idList)(plan.ban) }, { name: "Messages deleted", value: `${deleteDays} day(s)`, inline: true }, ...(skipNote ? [{ name: "Skipped", value: (0, safeText_1.truncate)(skipNote, 1024), inline: true }] : []), ...(capNote ? [{ name: "Over the limit", value: capNote }] : [])),
            ],
            confirmLabel: `Ban ${plan.ban.length}`,
        });
        if (answer !== "confirmed")
            return;
        // Roles can change while the prompt is open: plan again before acting.
        const fresh = await buildPlan(guild, interaction.user.id, plan.ban);
        if (!fresh) {
            await interaction.editReply({ content: "❌ I couldn't re-check the members (Discord didn't answer). Nothing was done.", embeds: [] });
            return;
        }
        const banned = [];
        const failed = [];
        const audit = (0, safeText_1.auditReason)(`Mass ban by ${interaction.user.tag}: ${reason}`);
        for (const [n, id] of fresh.ban.entries()) {
            try {
                await guild.members.ban(id, { reason: audit, deleteMessageSeconds: deleteDays * 86_400 });
                banned.push(id);
            }
            catch (err) {
                failed.push(id);
                logger_1.logger.warn(`Mass ban: could not ban ${id} in ${guild.id}:`, err);
            }
            if ((n + 1) % PROGRESS_EVERY === 0 && n + 1 < fresh.ban.length) {
                await interaction.editReply({ content: `⏳ Banning… ${n + 1}/${fresh.ban.length}`, embeds: [] }).catch(() => null);
            }
        }
        const caseIds = await (0, moderationCases_1.addModerationCases)(banned.map(userId => ({
            guildId: guild.id,
            userId,
            moderatorId: interaction.user.id,
            action: "ban",
            reason,
            details: `Mass ban of ${banned.length} | Deleted messages: ${deleteDays} day(s)`,
        })));
        const lateSkips = (0, massBan_1.summarizeSkips)(fresh.skipped);
        const summary = new discord_js_1.EmbedBuilder()
            .setColor(failed.length ? 0xFEE75C : 0x57F287)
            .setTitle(`🔨 Banned ${banned.length} of ${fresh.ban.length + fresh.skipped.length}`)
            .addFields({ name: "Banned", value: (0, massBan_1.idList)(banned) }, ...(failed.length ? [{ name: "Failed", value: `${(0, massBan_1.idList)(failed, 900)}\nCheck my Ban Members permission and role position, then run \`/massban\` again for these.` }] : []), ...(lateSkips ? [{ name: "Skipped after re-check", value: (0, safeText_1.truncate)(lateSkips, 1024) }] : []), ...(banned.length && caseIds.length === 0 ? [{ name: "⚠️ Cases", value: "The bans worked but the cases could not be saved." }] : []));
        await interaction.editReply({ content: "", embeds: [summary] });
        if (banned.length) {
            await (0, logging_1.sendGuildLog)(interaction.client, guild.id, {
                title: `🔨 Mass Ban (${banned.length})`,
                color: 0xED4245,
                description: `**Moderator:** ${interaction.user.tag} (<@${interaction.user.id}>)\n**Reason:** ${(0, safeText_1.truncate)(reason, 400)}\n**Messages deleted:** ${deleteDays} day(s)`,
                fields: [
                    { name: "Banned", value: (0, massBan_1.idList)(banned) },
                    ...(failed.length ? [{ name: "Failed", value: (0, massBan_1.idList)(failed) }] : []),
                ],
            }, "modActions");
        }
    },
};
exports.default = exports.command;
