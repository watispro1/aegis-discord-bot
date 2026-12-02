"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.command = void 0;
exports.tempRoleTargetProblem = tempRoleTargetProblem;
const embedStyle_1 = require("../../utils/embedStyle");
const discord_js_1 = require("discord.js");
const logger_1 = require("../../utils/logger");
const safeText_1 = require("../../utils/safeText");
const duration_1 = require("../../utils/duration");
const moderationPresets_1 = require("../../utils/moderationPresets");
const hierarchy_1 = require("../../permissions/hierarchy");
const logging_1 = require("../../services/logging");
const moderationCases_1 = require("../../services/moderationCases");
const modLogLinks_1 = require("../../services/modLogLinks");
const tempRole_1 = require("../../services/tempRole");
const tempRoleLogic_1 = require("../../services/tempRoleLogic");
const LIST_LIMIT = 20;
exports.command = {
    data: new discord_js_1.SlashCommandBuilder()
        .setName("temprole")
        .setDescription("Give a member a role that Aegis takes away after a set time.")
        .addSubcommand(sub => sub.setName("add").setDescription("Give a role for a limited time")
        .addUserOption(o => o.setName("user").setDescription("The member").setRequired(true))
        .addRoleOption(o => o.setName("role").setDescription("The role to give").setRequired(true))
        .addStringOption(o => o.setName("duration").setDescription("How long, e.g. 2h, 7d, 2 weeks (up to a year)").setAutocomplete(true).setMaxLength(64).setRequired(true))
        .addStringOption(o => o.setName("reason").setDescription("Reason (suggestions as you type)").setAutocomplete(true).setMaxLength(512)))
        .addSubcommand(sub => sub.setName("remove").setDescription("Take a temporary role off now and cancel its timer")
        .addUserOption(o => o.setName("user").setDescription("The member").setRequired(true))
        .addRoleOption(o => o.setName("role").setDescription("The role to take off").setRequired(true)))
        .addSubcommand(sub => sub.setName("list").setDescription("Show temporary roles that are still running")
        .addUserOption(o => o.setName("user").setDescription("Only this member's temporary roles")))
        .setDefaultMemberPermissions(discord_js_1.PermissionFlagsBits.ManageRoles),
    guildOnly: true,
    userPermissions: [discord_js_1.PermissionFlagsBits.ManageRoles],
    botPermissions: [discord_js_1.PermissionFlagsBits.ManageRoles],
    autocomplete: async (interaction) => {
        const focused = interaction.options.getFocused(true);
        if (focused.name === "duration") {
            await interaction.respond((0, moderationPresets_1.buildDurationSuggestions)(String(focused.value ?? ""), tempRoleLogic_1.TEMP_ROLE_PRESETS, { minSeconds: tempRoleLogic_1.TEMP_ROLE_MIN_SECONDS, maxSeconds: tempRoleLogic_1.TEMP_ROLE_MAX_SECONDS }));
            return;
        }
        await (0, moderationPresets_1.handleReasonAutocomplete)(interaction);
    },
    execute: async (interaction) => {
        const sub = interaction.options.getSubcommand();
        if (sub === "list")
            await runList(interaction);
        else if (sub === "add")
            await runAdd(interaction);
        else
            await runRemove(interaction);
    },
};
/** The hierarchy checks shared by add and remove; null when the role may be used. */
async function roleCheck(interaction, role) {
    const guild = interaction.guild;
    const me = guild.members.me ?? await guild.members.fetchMe().catch(() => null);
    return (0, tempRoleLogic_1.tempRoleBlock)({
        role: { id: role.id, position: role.position, managed: role.managed },
        guildId: guild.id,
        isOwner: guild.ownerId === interaction.user.id,
        actorTopPosition: await (0, hierarchy_1.memberTopRolePosition)(guild, interaction.user.id),
        botTopPosition: me?.roles.highest.position ?? 0,
    });
}
/** Moderators can time-limit roles on themselves or on members they outrank, never on the owner or anyone at or above them. */
function tempRoleTargetProblem(input) {
    if (input.actorId === input.targetId || (0, hierarchy_1.outranks)(input))
        return null;
    return input.ownerId === input.targetId
        ? "❌ You can't change the server owner's roles with `/temprole`."
        : "❌ You can't use `/temprole` on someone whose highest role is equal to or above yours.";
}
async function rankProblem(interaction, targetId, targetTopPosition) {
    const guild = interaction.guild;
    const actorTopPosition = (await (0, hierarchy_1.memberTopRolePosition)(guild, interaction.user.id)) ?? 0;
    return tempRoleTargetProblem({ ownerId: guild.ownerId, actorId: interaction.user.id, targetId, actorTopPosition, targetTopPosition });
}
async function runAdd(interaction) {
    const guild = interaction.guild;
    const user = interaction.options.getUser("user", true);
    const role = interaction.options.getRole("role", true);
    const reason = interaction.options.getString("reason")?.trim() || "No reason provided.";
    const parsed = (0, tempRoleLogic_1.parseTempRoleDuration)(interaction.options.getString("duration", true));
    if (!parsed.ok)
        return interaction.reply({ content: parsed.error, flags: discord_js_1.MessageFlags.Ephemeral });
    const block = await roleCheck(interaction, role);
    if (block)
        return interaction.reply({ content: block, flags: discord_js_1.MessageFlags.Ephemeral });
    const member = await guild.members.fetch(user.id).catch(() => null);
    if (!member)
        return interaction.reply({ content: "❌ That user isn't in this server.", flags: discord_js_1.MessageFlags.Ephemeral });
    const outranked = await rankProblem(interaction, user.id, member.roles.highest.position);
    if (outranked)
        return interaction.reply({ content: outranked, flags: discord_js_1.MessageFlags.Ephemeral });
    await interaction.deferReply({ flags: discord_js_1.MessageFlags.Ephemeral });
    const now = Date.now();
    const expiresAt = now + parsed.seconds * 1000;
    const pending = await (0, tempRole_1.findTempRole)(guild.id, user.id, role.id);
    const plan = (0, tempRoleLogic_1.planTempRoleAdd)({ memberHasRole: member.roles.cache.has(role.id), pendingExpiryMs: pending ? pending.executeAt.getTime() : null, newExpiryMs: expiresAt });
    if (plan.kind === "already-permanent") {
        return interaction.editReply(`ℹ️ ${user.tag} already has ${role} without a timer, so I left it alone. Take it off first if you want it to be temporary.`);
    }
    if (plan.kind === "already-longer") {
        return interaction.editReply(`ℹ️ ${user.tag} already has ${role} until <t:${Math.floor(plan.currentExpiryMs / 1000)}:f>, which is later. Use \`/temprole remove\` first to shorten it.`);
    }
    if (plan.kind === "add") {
        try {
            await member.roles.add(role, (0, safeText_1.auditReason)(`Temporary role for ${(0, duration_1.formatDurationLong)(parsed.seconds)}: ${reason} | By ${interaction.user.tag}`));
        }
        catch (err) {
            logger_1.logger.warn(`temprole: could not add ${role.id} to ${user.id} in ${guild.id}`, err);
            return interaction.editReply("❌ I couldn't give that role. Check my Manage Roles permission and role position.");
        }
    }
    const durationLabel = (0, duration_1.formatDurationLong)(parsed.seconds);
    const caseId = await (0, moderationCases_1.addModerationCase)({
        guildId: guild.id,
        userId: user.id,
        moderatorId: interaction.user.id,
        action: "temprole",
        reason,
        details: `Role: ${role.name} (${role.id}) | ${plan.kind === "extend" ? "Extended to" : "Length"}: ${durationLabel}`,
    });
    // Replace any earlier timer for this role so only one removal is pending.
    await (0, tempRole_1.clearTempRole)(guild.id, user.id, role.id).catch(err => logger_1.logger.warn(`temprole: could not clear old timer for ${user.id}`, err));
    let scheduled = true;
    try {
        await (0, tempRole_1.scheduleTempRoleRemoval)(interaction.client, {
            guildId: guild.id,
            channelId: interaction.channelId,
            userId: user.id,
            executeAt: new Date(expiresAt),
            payload: { roleId: role.id, moderatorId: interaction.user.id, moderatorTag: interaction.user.tag, reason, durationSeconds: parsed.seconds, caseId, setAt: now },
        });
    }
    catch (err) {
        scheduled = false;
        logger_1.logger.error(`temprole: could not schedule removal of ${role.id} from ${user.id} in ${guild.id}`, err);
    }
    const ends = `<t:${Math.floor(expiresAt / 1000)}:R>`;
    const embed = new discord_js_1.EmbedBuilder()
        .setColor(embedStyle_1.COLORS.brand)
        .setTitle(plan.kind === "extend" ? "🏷️ Temporary Role Extended" : "🏷️ Temporary Role Given")
        .addFields({ name: "👤 Member", value: `${user.tag} (<@${user.id}>)`, inline: false }, { name: "🎭 Role", value: `${role}`, inline: true }, { name: "⏳ Length", value: scheduled ? `${durationLabel}, ends ${ends}` : `${durationLabel}. ⚠️ The removal timer could not be saved; take the role off by hand.`, inline: true }, { name: "📝 Reason", value: reason, inline: false })
        .setFooter((0, embedStyle_1.caseFooter)(caseId))
        .setTimestamp();
    await interaction.editReply({ embeds: [embed] });
    await (0, logging_1.sendGuildLog)(interaction.client, guild.id, {
        title: plan.kind === "extend" ? "🏷️ Temporary Role Extended" : "🏷️ Temporary Role Given",
        color: embedStyle_1.COLORS.brand,
        description: `**User:** ${user.tag} (<@${user.id}>)\n**Role:** ${role}\n**Length:** ${durationLabel} (ends ${ends})\n**Reason:** ${reason}\n**Moderator:** ${interaction.user.tag}`,
    }, "modActions", caseId ? [(0, modLogLinks_1.modLogRow)(guild.id, user.id, caseId)] : undefined);
}
async function runRemove(interaction) {
    const guild = interaction.guild;
    const user = interaction.options.getUser("user", true);
    const role = interaction.options.getRole("role", true);
    const block = await roleCheck(interaction, role);
    if (block)
        return interaction.reply({ content: block, flags: discord_js_1.MessageFlags.Ephemeral });
    await interaction.deferReply({ flags: discord_js_1.MessageFlags.Ephemeral });
    const member = await guild.members.fetch(user.id).catch(() => null);
    const outranked = member ? await rankProblem(interaction, user.id, member.roles.highest.position) : null;
    if (outranked)
        return interaction.editReply(outranked);
    const cleared = await (0, tempRole_1.clearTempRole)(guild.id, user.id, role.id);
    const hadRole = Boolean(member?.roles.cache.has(role.id));
    if (!cleared && !hadRole)
        return interaction.editReply(`ℹ️ ${user.tag} doesn't have ${role} and has no timer for it.`);
    if (!cleared)
        return interaction.editReply(`ℹ️ ${user.tag} has ${role}, but not as a temporary role. Remove it with Discord's role menu if you meant to.`);
    if (member && hadRole) {
        try {
            await member.roles.remove(role, (0, safeText_1.auditReason)(`Temporary role removed early | By ${interaction.user.tag}`));
        }
        catch (err) {
            logger_1.logger.warn(`temprole: could not remove ${role.id} from ${user.id} in ${guild.id}`, err);
            return interaction.editReply("❌ I cancelled the timer but couldn't take the role off. Check my role position and remove it by hand.");
        }
    }
    await interaction.editReply(`✅ Took ${role} off ${user.tag}${hadRole ? "" : " (they no longer had it)"} and cancelled its timer.`);
    await (0, logging_1.sendGuildLog)(interaction.client, guild.id, {
        title: "🏷️ Temporary Role Removed",
        color: embedStyle_1.COLORS.ok,
        description: `**User:** ${user.tag} (<@${user.id}>)\n**Role:** ${role}\n**Removed early by:** ${interaction.user.tag}`,
    }, "modActions");
}
async function runList(interaction) {
    const guild = interaction.guild;
    const user = interaction.options.getUser("user");
    await interaction.deferReply({ flags: discord_js_1.MessageFlags.Ephemeral });
    const entries = await (0, tempRole_1.listTempRoles)(guild.id, user?.id);
    if (!entries.length)
        return interaction.editReply(user ? `ℹ️ ${user.tag} has no temporary roles running.` : "ℹ️ No temporary roles are running in this server.");
    const lines = entries.slice(0, LIST_LIMIT).map(e => (0, tempRoleLogic_1.tempRoleListLine)({ userId: e.userId, roleId: e.payload.roleId, expiresAtMs: e.executeAt.getTime(), reason: e.payload.reason }, !user));
    const embed = new discord_js_1.EmbedBuilder()
        .setColor(embedStyle_1.COLORS.brand)
        .setTitle(user ? `🏷️ Temporary roles for ${user.tag}` : "🏷️ Temporary roles")
        .setDescription(lines.join("\n"))
        .setFooter({ text: entries.length > LIST_LIMIT ? `Showing the ${LIST_LIMIT} ending soonest of ${entries.length}` : `${entries.length} running` });
    await interaction.editReply({ embeds: [embed] });
}
exports.default = exports.command;
