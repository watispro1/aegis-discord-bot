"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.command = void 0;
exports.trustEmbed = trustEmbed;
exports.describeTrustConfig = describeTrustConfig;
exports.lowTrustRoleProblem = lowTrustRoleProblem;
exports.replyWithTrust = replyWithTrust;
/**
 * /trust user — explainable Trust Score v2 for one member (Moderate Members, ephemeral).
 * /trust config — settings and opt-in integrations (Manage Server).
 */
const discord_js_1 = require("discord.js");
const lowTrustSync_1 = require("../../services/lowTrustSync");
const configuration_1 = require("../../services/configuration");
const trustService_1 = require("../../services/trustService");
const trustEngine_1 = require("../../services/trustEngine");
const trustScore_1 = require("../../services/trustScore");
const logging_1 = require("../../services/logging");
const BAND_COLOR = {
    trusted: 0x57f287, established: 0x5865f2, neutral: 0xfee75c, low: 0xffa500, "high-risk": 0xed4245,
};
function trustEmbed(tag, avatar, r, config) {
    const lines = r.factors.map(f => `\`${(0, trustEngine_1.formatPoints)(f.points).padStart(6)}\` **${f.label}** · ${f.detail}`);
    return new discord_js_1.EmbedBuilder()
        .setColor(BAND_COLOR[r.band])
        .setAuthor({ name: `Trust Score — ${tag}`, iconURL: avatar ?? undefined })
        .setTitle(`${r.score}/100 · ${r.bandLabel}`)
        .setDescription(`${(0, trustScore_1.scoreBar)(r.score)}${(0, trustEngine_1.isLowTrust)(r.score, config) ? `\n⚠️ Below this server's low-trust threshold (${config.lowThreshold}).` : ""}`)
        .addFields({ name: "Why", value: lines.join("\n").slice(0, 1024) })
        .setFooter({ text: `Preset: ${r.preset} · counts and dates only, never message content` });
}
function describeTrustConfig(c) {
    return [
        `**Integrations:** ${c.enabled ? "on" : "off"}`,
        `**Preset:** ${c.preset}`,
        `**Low-trust threshold:** below ${c.lowThreshold}`,
        `**Link filter only for low trust:** ${c.linkFilterLowTrustOnly ? "yes" : "no"}`,
        `**Incident join gate uses trust:** ${c.incidentGate ? "yes" : "no"}`,
        `**Low-trust role:** ${c.lowTrustRoleId ? `<@&${c.lowTrustRoleId}>` : "off"}`,
    ].join("\n");
}
/** Why a role can't be the low-trust role, or null. Same hierarchy rule as the dashboard. */
function lowTrustRoleProblem(role, guildId, botTop, actorTop, actorIsOwner) {
    if (role.id === guildId)
        return "@everyone can't be the low-trust role.";
    if (role.managed)
        return "That role is managed by an integration.";
    if (role.position >= botTop)
        return "That role is above (or equal to) Aegis's highest role, so Aegis can't give it.";
    if (!actorIsOwner && role.position >= actorTop)
        return "That role is above (or equal to) your highest role.";
    return null;
}
/** The /trust user reply. */
async function replyWithTrust(interaction, user, current, o) {
    await interaction.deferReply(o.ephemeral ? { flags: discord_js_1.MessageFlags.Ephemeral } : {});
    const guild = interaction.guild;
    const member = await guild.members.fetch(user.id).catch(() => null);
    if (!member) {
        await interaction.editReply("❌ That user isn't in this server, so there is no tenure or roles to score. Use `/case` or the dashboard member page for their record.");
        return;
    }
    if (user.bot) {
        await interaction.editReply("🤖 Bots aren't scored: only someone with Manage Server can add one.");
        return;
    }
    const result = await (0, trustService_1.getMemberTrust)((0, trustService_1.subjectFromMember)(member), { fresh: true, preset: current.preset });
    await interaction.editReply({ embeds: [trustEmbed(user.tag, user.displayAvatarURL(), result, current)] });
}
exports.command = {
    data: new discord_js_1.SlashCommandBuilder()
        .setName("trust")
        .setDescription("Explainable Trust Score for members, and its settings.")
        .setDefaultMemberPermissions(discord_js_1.PermissionFlagsBits.ModerateMembers)
        .addSubcommand(s => s.setName("user").setDescription("Show a member's Trust Score with every factor explained")
        .addUserOption(o => o.setName("user").setDescription("Member to check").setRequired(true)))
        .addSubcommand(s => s.setName("config").setDescription("Trust Score settings and integrations (Manage Server)")
        .addBooleanOption(o => o.setName("enabled").setDescription("Turn the integrations below on or off"))
        .addStringOption(o => o.setName("preset").setDescription("How strict the score is")
        .addChoices(...trustEngine_1.TRUST_PRESETS.map(p => ({ name: p, value: p }))))
        .addIntegerOption(o => o.setName("threshold").setDescription("Scores below this are low trust (5–90, default 30)").setMinValue(5).setMaxValue(90))
        .addBooleanOption(o => o.setName("link_filter_low_trust_only").setDescription("Automod link filter only applies to low-trust members"))
        .addBooleanOption(o => o.setName("incident_gate").setDescription("Incident Mode's join gate also gates low-trust joins"))
        .addRoleOption(o => o.setName("low_trust_role").setDescription("Give this role to low-trust members; taken away when their score recovers"))
        .addBooleanOption(o => o.setName("clear_low_trust_role").setDescription("Stop giving a low-trust role"))),
    guildOnly: true,
    // Used by subcommands, buttons or background work; requested on the invite, checked where used.
    featurePermissions: [discord_js_1.PermissionFlagsBits.ManageRoles],
    userPermissions: [discord_js_1.PermissionFlagsBits.ModerateMembers],
    execute: async (interaction) => {
        const guild = interaction.guild;
        const sub = interaction.options.getSubcommand();
        const current = (0, trustEngine_1.normalizeTrustConfig)((await (0, configuration_1.getGuildConfig)(guild.id)).trust);
        if (sub === "user") {
            await replyWithTrust(interaction, interaction.options.getUser("user", true), current, { ephemeral: true });
            return;
        }
        // config
        if (!interaction.memberPermissions?.has(discord_js_1.PermissionFlagsBits.ManageGuild)) {
            await interaction.reply({ content: "❌ Changing Trust Score settings needs **Manage Server**.", flags: discord_js_1.MessageFlags.Ephemeral });
            return;
        }
        const enabled = interaction.options.getBoolean("enabled");
        const preset = interaction.options.getString("preset");
        const threshold = interaction.options.getInteger("threshold");
        const links = interaction.options.getBoolean("link_filter_low_trust_only");
        const gate = interaction.options.getBoolean("incident_gate");
        const role = interaction.options.getRole("low_trust_role");
        const clearRole = interaction.options.getBoolean("clear_low_trust_role") === true;
        const changed = [enabled, preset, threshold, links, gate, role].some(v => v !== null) || clearRole;
        if (!changed) {
            await interaction.reply({ embeds: [new discord_js_1.EmbedBuilder().setColor(0x5865f2).setTitle("Trust Score settings").setDescription(describeTrustConfig(current))], flags: discord_js_1.MessageFlags.Ephemeral });
            return;
        }
        if (role && clearRole) {
            await interaction.reply({ content: "❌ Pick a low-trust role or clear it, not both.", flags: discord_js_1.MessageFlags.Ephemeral });
            return;
        }
        if (role) {
            const me = guild.members.me ?? await guild.members.fetchMe().catch(() => null);
            const actor = await guild.members.fetch(interaction.user.id).catch(() => null);
            const problem = lowTrustRoleProblem({ id: role.id, managed: Boolean(role.managed), position: role.position }, guild.id, me?.roles.highest.position ?? 0, actor?.roles.highest.position ?? 0, guild.ownerId === interaction.user.id);
            if (problem) {
                await interaction.reply({ content: `❌ ${problem}`, flags: discord_js_1.MessageFlags.Ephemeral });
                return;
            }
        }
        const next = (0, trustEngine_1.normalizeTrustConfig)({
            ...current,
            ...(enabled !== null ? { enabled } : {}),
            ...(preset ? { preset } : {}),
            ...(threshold !== null ? { lowThreshold: threshold } : {}),
            ...(links !== null ? { linkFilterLowTrustOnly: links } : {}),
            ...(gate !== null ? { incidentGate: gate } : {}),
            ...(role ? { lowTrustRoleId: role.id } : {}),
            ...(clearRole ? { lowTrustRoleId: null } : {}),
        });
        await (0, configuration_1.updateGuildConfig)(guild.id, { trust: next });
        (0, trustService_1.clearTrustCache)(guild.id);
        (0, lowTrustSync_1.queueGuildSweep)(guild.id);
        await (0, logging_1.sendGuildLog)(interaction.client, guild.id, {
            title: "🧭 Trust Score settings changed",
            color: 0x5865f2,
            description: `${interaction.user.tag} (<@${interaction.user.id}>) updated Trust Score settings.\n\n${describeTrustConfig(next)}`,
        }, "modActions").catch(() => null);
        await interaction.reply({
            embeds: [new discord_js_1.EmbedBuilder().setColor(0x57f287).setTitle("✅ Trust Score settings saved").setDescription(describeTrustConfig(next))
                    .setFooter({ text: next.enabled ? "Integrations are on." : "Integrations are off: /trust user still works." })],
            flags: discord_js_1.MessageFlags.Ephemeral,
        });
    },
};
exports.default = exports.command;
