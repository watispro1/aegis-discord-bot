"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.moduleLines = moduleLines;
exports.renderModuleLines = renderModuleLines;
exports.runConfigOverview = runConfigOverview;
/**
 * /config overview: one screen with every module's state (on, off, or on but
 * missing something it needs) and the server-wide permissions Aegis lacks.
 * Per-channel checks stay in /diagnostics.
 */
const discord_js_1 = require("discord.js");
const links_1 = require("../../config/links");
const embedStyle_1 = require("../../utils/embedStyle");
const automod_1 = require("../../services/automod");
const starboard_1 = require("../../services/starboard");
const verificationService_1 = require("../../services/verificationService");
const ticketSettings_1 = require("../../services/ticketSettings");
const trustEngine_1 = require("../../services/trustEngine");
const guildConfigNormalize_1 = require("../../services/guildConfigNormalize");
const diagnostics_1 = require("../config/diagnostics");
const mediaSafety_1 = require("../../services/mediaSafety");
const embedStyle_2 = require("../../utils/embedStyle");
const ICON = { on: "✅", off: "⚪", attention: "⚠️" };
/** Every module's line, in the order the dashboard sidebar lists them. Pure; tested directly. */
function moduleLines(o) {
    const g = o.guild;
    const switches = (0, guildConfigNormalize_1.normalizeModuleSwitches)(g.modules);
    const rules = (0, automod_1.enabledAutomodRules)(o.automod);
    const trust = (0, trustEngine_1.normalizeTrustConfig)(g.trust);
    const channelModule = (name, enabled, channelId, fix) => !enabled ? { name, state: "off", detail: "Off", fix }
        : channelId ? { name, state: "on", detail: `<#${channelId}>` }
            : { name, state: "attention", detail: "On, but no channel is set", fix };
    return [
        channelModule("Logging", g.loggingEnabled, g.loggingChannelId, "`/logging channel`"),
        { name: "Automod", state: rules.length ? "on" : "off", detail: rules.length ? `${rules.length} of ${automod_1.AUTOMOD_RULE_KEYS.length} rules on` : "All rules off", fix: rules.length ? undefined : "`/automod`" },
        { name: "Escalation", state: g.escalation.enabled ? (g.escalation.thresholds.length ? "on" : "attention") : "off",
            detail: g.escalation.enabled ? `${g.escalation.thresholds.length} step${g.escalation.thresholds.length === 1 ? "" : "s"}` : "Off", fix: g.escalation.enabled && g.escalation.thresholds.length ? undefined : "`/escalation add`" },
        channelModule("ModMail", g.modmail?.enabled === true, g.modmail?.channelId, "`/modmail setup`"),
        channelModule("Staff digest", g.digest?.enabled === true, g.digest?.channelId ?? g.loggingChannelId, "`/digest setup`"),
        { name: "Trust integrations", state: trust.enabled ? "on" : "off", detail: trust.enabled ? `Low trust below ${trust.lowThreshold}${trust.lowTrustRoleId ? `, role <@&${trust.lowTrustRoleId}>` : ""}` : "Off", fix: trust.enabled ? undefined : "`/trust config`" },
        channelModule("Welcome", g.welcomeEnabled, g.welcomeChannelId, "`/welcome`"),
        channelModule("Goodbye", g.goodbyeEnabled === true, g.goodbyeChannelId, "the dashboard's Welcome & Goodbye page"),
        { name: "Verification", state: o.verification?.enabled ? "on" : "off", detail: o.verification?.enabled ? `Gives <@&${o.verification.verifiedRoleId}>` : "Off", fix: o.verification?.enabled ? undefined : "`/verify setup`" },
        { name: "Tickets", state: switches.tickets ? "on" : "off", detail: switches.tickets ? (o.ticketLogChannelId ? `Transcripts to <#${o.ticketLogChannelId}>` : "On, no transcript channel") : "Switched off", fix: switches.tickets ? undefined : "the dashboard's Modules page" },
        channelModule("Starboard", o.starboard?.enabled === true, o.starboard?.channelId, "`/starboard setup`"),
        { name: "Suggestions", state: g.suggestionsChannelId ? "on" : "off", detail: g.suggestionsChannelId ? `<#${g.suggestionsChannelId}>` : "No channel", fix: g.suggestionsChannelId ? undefined : "`/config suggestions`" },
        { name: "Autoresponders", state: g.autorespondersEnabled === false ? "off" : "on", detail: g.autorespondersEnabled === false ? "Switched off" : "On" },
        { name: "Giveaways", state: switches.giveaways ? "on" : "off", detail: switches.giveaways ? "On" : "Switched off" },
        { name: "Scheduled messages", state: switches.scheduled ? "on" : "off", detail: switches.scheduled ? "On" : "Switched off" },
        { name: "Ban appeals", state: switches.appeals ? "on" : "off", detail: switches.appeals ? "On" : "Switched off" },
        { name: "Flagged media", state: (0, mediaSafety_1.normalizeMediaSafety)(g.mediaSafety).enabled ? "on" : "off", detail: (0, mediaSafety_1.mediaSafetySummary)(g.mediaSafety), fix: "`/config media-safety`" },
    ];
}
function renderModuleLines(lines) {
    return lines.map(l => `${ICON[l.state]} **${l.name}**: ${l.detail}${l.state !== "on" && l.fix ? ` · set up with ${l.fix}` : ""}`).join("\n");
}
async function runConfigOverview(interaction, guild) {
    const guildId = interaction.guildId;
    const [automod, starboard, verification, tickets] = await Promise.all([
        (0, automod_1.getAutomodConfig)(guildId),
        (0, starboard_1.getStarboardConfig)(guildId).catch(() => null),
        (0, verificationService_1.getVerificationConfig)(guildId).catch(() => null),
        (0, ticketSettings_1.getTicketSettings)(guildId).catch(() => null),
    ]);
    const lines = moduleLines({ guild, automod, starboard, verification, ticketLogChannelId: tickets?.logChannelId ?? null });
    const me = interaction.guild?.members.me ?? null;
    const missing = me ? (0, diagnostics_1.invitePermissionReport)(me.permissions).missing : [];
    const on = lines.filter(l => l.state === "on").length;
    const attention = lines.filter(l => l.state === "attention").length;
    const embed = new discord_js_1.EmbedBuilder()
        .setColor(attention || missing.length ? embedStyle_1.COLORS.warn : embedStyle_1.COLORS.ok)
        .setTitle(`⚙️ ${interaction.guild?.name ?? "Server"} at a glance`)
        .setDescription(renderModuleLines(lines).slice(0, 4000))
        .addFields({
        name: "Aegis's permissions",
        value: !me ? "Couldn't read Aegis's permissions here."
            : missing.length ? `Missing ${missing.map(f => `**${(0, embedStyle_2.permissionName)(f)}**`).join(", ")}`.slice(0, 1024) : "✅ Every permission the invite asks for.",
    })
        .setFooter((0, embedStyle_1.footer)(`${on} of ${lines.length} on${attention ? `, ${attention} need attention` : ""}. Run /diagnostics for per-channel checks.`));
    const row = new discord_js_1.ActionRowBuilder().addComponents(new discord_js_1.ButtonBuilder().setLabel("Open the web dashboard").setStyle(discord_js_1.ButtonStyle.Link).setURL((0, links_1.dashboardUrl)(guildId)).setEmoji("🌐"));
    await interaction.editReply({ embeds: [embed], components: [row], allowedMentions: { parse: [] } });
}
