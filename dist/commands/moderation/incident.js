"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.command = void 0;
exports.startOptionsFrom = startOptionsFrom;
exports.describeIncident = describeIncident;
/**
 * /incident start|end|status|auto: Incident Mode. One command puts a server
 * under raid protection (slowmode, lock, join gate, paused invites) and
 * records every change so ending it, by hand or on expiry, puts the server
 * back exactly as it was. Manage Server only.
 */
const discord_js_1 = require("discord.js");
const duration_1 = require("../../utils/duration");
const channels_1 = require("../../utils/channels");
const configuration_1 = require("../../services/configuration");
const incidentDiscord_1 = require("../../services/incidentDiscord");
const incidentLogic_1 = require("../../services/incidentLogic");
const links_1 = require("../../config/links");
/** Reads /incident start's options over the server's saved defaults. Exported for tests. */
function startOptionsFrom(get, defaults) {
    const rawDuration = get.string("duration");
    const duration = rawDuration ? (0, incidentLogic_1.parseIncidentDuration)(rawDuration, duration_1.parseFriendlyDuration) : { minutes: defaults.durationMinutes };
    if ("error" in duration)
        return duration;
    const lock = get.string("lock") ?? defaults.lockMode;
    const lockChannel = get.channelId("channel");
    if (lock === "channel" && !lockChannel)
        return { error: "Pick the `channel` to lock, or choose another `lock` option." };
    return {
        options: {
            ...defaults,
            durationMinutes: duration.minutes,
            slowmodeSeconds: get.integer("slowmode") ?? defaults.slowmodeSeconds,
            lockMode: lock === "channel" ? "selected" : lock,
            lockChannelIds: lock === "channel" ? [lockChannel] : defaults.lockChannelIds,
            joinGate: get.string("join_gate") ?? defaults.joinGate,
            minAccountAgeDays: get.integer("min_account_age") ?? defaults.minAccountAgeDays,
            pauseInvites: get.boolean("pause_invites") ?? defaults.pauseInvites,
        },
    };
}
function describeIncident(rec) {
    const o = rec.options;
    const ends = Math.floor(rec.endsAt.getTime() / 1000);
    return new discord_js_1.EmbedBuilder()
        .setColor(rec.status === "ended" ? 0x57f287 : 0xed4245)
        .setTitle(rec.status === "ended" ? "Incident ended" : "🚨 Incident Mode is on")
        .setDescription(`**Reason:** ${rec.reason}\n${rec.status === "ended" ? "" : `Ends <t:${ends}:R> (<t:${ends}:t>) or with \`/incident end\`.`}`)
        .addFields({ name: "Summary", value: (0, incidentLogic_1.summarizeIncident)({ startedAt: rec.startedAt, endedAt: rec.endedAt, counts: rec.counts, changes: rec.changes, invitesPaused: rec.invitesPaused, caseIds: rec.caseIds }).join("\n").slice(0, 1024) }, { name: "Join gate", value: o.joinGate === "off" ? "Off" : `${o.joinGate === "kick" ? "Kick" : `Time out (${(0, incidentLogic_1.formatMinutes)(o.gateTimeoutMinutes)})`} accounts under ${o.minAccountAgeDays} day(s)`, inline: true }, { name: "Slowmode", value: o.slowmodeSeconds ? `${o.slowmodeSeconds}s` : "Off", inline: true })
        .setFooter({ text: `Incident ${rec.id.slice(0, 8)} · started by ${rec.startedBy.tag}` });
}
exports.command = {
    data: new discord_js_1.SlashCommandBuilder()
        .setName("incident")
        .setDescription("Incident Mode: raid protection that restores your server exactly when it ends.")
        .setDefaultMemberPermissions(discord_js_1.PermissionFlagsBits.ManageGuild)
        .setDMPermission(false)
        .addSubcommand(sub => sub.setName("start").setDescription("Start Incident Mode (slowmode, lock, join gate, paused invites).")
        .addStringOption(o => o.setName("reason").setDescription("Why (shown in the mod log and report)").setMaxLength(300))
        .addStringOption(o => o.setName("duration").setDescription("Auto-ends after this long, up to 24h (default: server setting, 1h)").setMaxLength(16))
        .addIntegerOption(o => o.setName("slowmode").setDescription("Slowmode seconds for public channels (0 = leave slowmode alone)").setMinValue(0).setMaxValue(incidentLogic_1.MAX_SLOWMODE_SECONDS))
        .addStringOption(o => o.setName("lock").setDescription("Stop @everyone sending messages").addChoices({ name: "Don't lock", value: "none" }, { name: "Every public channel", value: "public" }, { name: "One channel (pick it in `channel`)", value: "channel" }, { name: "The channels saved on the dashboard", value: "selected" }))
        .addChannelOption(o => o.setName("channel").setDescription("Channel to lock when lock is 'One channel'").addChannelTypes(discord_js_1.ChannelType.GuildText, discord_js_1.ChannelType.GuildAnnouncement))
        .addStringOption(o => o.setName("join_gate").setDescription("What happens to new accounts that join").addChoices({ name: "Time them out", value: "timeout" }, { name: "Kick them", value: "kick" }, { name: "Nothing", value: "off" }))
        .addIntegerOption(o => o.setName("min_account_age").setDescription("Gate accounts younger than this many days (default 7)").setMinValue(1).setMaxValue(365))
        .addBooleanOption(o => o.setName("pause_invites").setDescription("Pause server invites (Aegis needs Manage Server)")))
        .addSubcommand(sub => sub.setName("end").setDescription("End Incident Mode and restore every change it made.")
        .addStringOption(o => o.setName("reason").setDescription("Why it is over").setMaxLength(300)))
        .addSubcommand(sub => sub.setName("status").setDescription("Show the active incident, or the last one."))
        .addSubcommand(sub => sub.setName("auto").setDescription("Auto-start Incident Mode when many accounts join at once (off by default).")
        .addBooleanOption(o => o.setName("enabled").setDescription("Turn the auto-trigger on or off").setRequired(true))
        .addIntegerOption(o => o.setName("joins").setDescription("Joins that count as a burst (default 10)").setMinValue(3).setMaxValue(500))
        .addIntegerOption(o => o.setName("seconds").setDescription("Within this many seconds (default 30)").setMinValue(5).setMaxValue(600))),
    category: "moderation",
    userPermissions: [discord_js_1.PermissionFlagsBits.ManageGuild],
    guildOnly: true,
    // Used by subcommands, buttons or background work; requested on the invite, checked where used.
    featurePermissions: [discord_js_1.PermissionFlagsBits.ManageChannels, discord_js_1.PermissionFlagsBits.ManageRoles, discord_js_1.PermissionFlagsBits.ModerateMembers, discord_js_1.PermissionFlagsBits.KickMembers, discord_js_1.PermissionFlagsBits.ManageGuild],
    cooldownMs: 3000,
    async execute(interaction) {
        if (!interaction.inCachedGuild()) {
            await interaction.reply({ content: "❌ Use this inside a server.", flags: discord_js_1.MessageFlags.Ephemeral });
            return;
        }
        if (!interaction.memberPermissions.has(discord_js_1.PermissionFlagsBits.ManageGuild)) {
            await interaction.reply({ content: "❌ Incident Mode needs **Manage Server**.", flags: discord_js_1.MessageFlags.Ephemeral });
            return;
        }
        const guild = interaction.guild;
        const svc = (0, incidentDiscord_1.incidentService)(interaction.client);
        const sub = interaction.options.getSubcommand();
        const actor = { id: interaction.user.id, tag: interaction.user.tag };
        if (sub === "status") {
            const current = await svc.getActive(guild.id);
            const last = current ?? (await svc.list(guild.id, 1))[0] ?? null;
            if (!last) {
                await interaction.reply({ content: "No incidents yet. Start one with `/incident start`; set defaults on the dashboard's Incident page.", flags: discord_js_1.MessageFlags.Ephemeral });
                return;
            }
            await interaction.reply({ content: current ? undefined : "No incident is active. The last one:", embeds: [describeIncident(last)], flags: discord_js_1.MessageFlags.Ephemeral });
            return;
        }
        if (sub === "auto") {
            const config = await (0, configuration_1.getGuildConfig)(guild.id);
            const current = (0, incidentLogic_1.normalizeIncidentConfig)(config.incident);
            const next = (0, incidentLogic_1.normalizeIncidentConfig)({
                ...current,
                autoTrigger: {
                    enabled: interaction.options.getBoolean("enabled", true),
                    joins: interaction.options.getInteger("joins") ?? current.autoTrigger.joins,
                    seconds: interaction.options.getInteger("seconds") ?? current.autoTrigger.seconds,
                },
            });
            await (0, configuration_1.updateGuildConfig)(guild.id, { incident: next });
            await interaction.reply({
                content: next.autoTrigger.enabled
                    ? `✅ Incident Mode will start on its own when **${next.autoTrigger.joins}** accounts join within **${next.autoTrigger.seconds}s**, using the dashboard defaults.`
                    : "✅ Auto-trigger is off. Incident Mode only starts when staff run `/incident start`.",
                flags: discord_js_1.MessageFlags.Ephemeral,
            });
            return;
        }
        if (sub === "end") {
            await interaction.deferReply({ flags: discord_js_1.MessageFlags.Ephemeral });
            const result = await svc.end(guild.id, { actor, reason: interaction.options.getString("reason") ?? "Ended by staff" });
            if (!result.ok) {
                await interaction.editReply(result.error === "busy" ? "⏳ Incident Mode is changing right now; try again in a few seconds." : "No incident is active.");
                return;
            }
            await interaction.editReply({
                content: `✅ Incident ended. Restored ${result.restored} channel(s).${result.notes.length ? `\n${result.notes.slice(0, 8).map(n => `• ${n}`).join("\n")}` : ""}\nThe full report is in the mod log and on the dashboard.`,
                embeds: [describeIncident(result.incident)],
            });
            return;
        }
        // start
        const config = await (0, configuration_1.getGuildConfig)(guild.id);
        const defaults = (0, incidentLogic_1.normalizeIncidentConfig)(config.incident).defaults;
        const parsed = startOptionsFrom({
            string: n => interaction.options.getString(n),
            integer: n => interaction.options.getInteger(n),
            boolean: n => interaction.options.getBoolean(n),
            channelId: n => interaction.options.getChannel(n)?.id ?? null,
        }, defaults);
        if ("error" in parsed) {
            await interaction.reply({ content: `❌ ${parsed.error}`, flags: discord_js_1.MessageFlags.Ephemeral });
            return;
        }
        const picked = interaction.options.getChannel("channel");
        if (picked && (0, channels_1.isObfuscatedChannel)(picked)) {
            await interaction.reply({ content: `❌ ${(0, channels_1.hiddenChannelMessage)(picked.id)}`, flags: discord_js_1.MessageFlags.Ephemeral });
            return;
        }
        await interaction.deferReply({ flags: discord_js_1.MessageFlags.Ephemeral });
        const result = await svc.start(guild.id, { options: parsed.options, reason: interaction.options.getString("reason") ?? "", trigger: "command", actor });
        if (!result.ok) {
            await interaction.editReply(result.error === "busy" ? "⏳ Incident Mode is changing right now; try again in a few seconds." : "An incident is already active. See `/incident status`, or end it with `/incident end`.");
            return;
        }
        const skipped = result.skipped.slice(0, 6).map(s => `• #${s.name}: ${s.reason}`);
        await interaction.editReply({
            content: [
                "🚨 Incident Mode is on. Staff were alerted in the mod log (no pings).",
                result.invitesNote ? `⚠️ ${result.invitesNote}` : null,
                skipped.length ? `Skipped:\n${skipped.join("\n")}${result.skipped.length > 6 ? `\n…and ${result.skipped.length - 6} more` : ""}` : null,
                `Live timeline: ${(0, links_1.dashboardUrl)(guild.id)}/incident`,
            ].filter(Boolean).join("\n"),
            embeds: [describeIncident(result.incident)],
        });
    },
};
exports.default = exports.command;
