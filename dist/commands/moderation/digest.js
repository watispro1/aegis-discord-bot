"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.command = exports.COMMON_TIME_ZONES = void 0;
/** /digest — the opt-in weekly staff digest (Manage Server). */
const discord_js_1 = require("discord.js");
const configuration_1 = require("../../services/configuration");
const digestLogic_1 = require("../../services/digestLogic");
const digestService_1 = require("../../services/digestService");
const autocomplete_1 = require("../../utils/autocomplete");
const channels_1 = require("../../utils/channels");
const confirmation_1 = require("../../utils/confirmation");
const embedStyle_1 = require("../../utils/embedStyle");
/** Offered by autocomplete; any valid IANA zone is accepted. */
exports.COMMON_TIME_ZONES = [
    "UTC", "America/New_York", "America/Chicago", "America/Denver", "America/Los_Angeles", "America/Sao_Paulo", "America/Toronto",
    "Europe/London", "Europe/Berlin", "Europe/Paris", "Europe/Madrid", "Europe/Moscow", "Africa/Lagos", "Asia/Dubai", "Asia/Kolkata",
    "Asia/Singapore", "Asia/Tokyo", "Asia/Manila", "Australia/Sydney", "Pacific/Auckland",
];
exports.command = {
    data: new discord_js_1.SlashCommandBuilder()
        .setName("digest")
        .setDescription("Weekly staff digest: cases, joins, automod, trust and open tickets in one post.")
        .setDefaultMemberPermissions(discord_js_1.PermissionFlagsBits.ManageGuild)
        .addSubcommand(s => s.setName("setup").setDescription("Turn the digest on and choose when and where it posts")
        .addChannelOption(o => o.setName("channel").setDescription("Where to post (default: the mod log channel)").addChannelTypes(discord_js_1.ChannelType.GuildText))
        .addIntegerOption(o => o.setName("day").setDescription("Day of the week (default Monday)").addChoices(...digestLogic_1.DAY_NAMES.map((d, i) => ({ name: d, value: i }))))
        .addIntegerOption(o => o.setName("hour").setDescription("Hour, 0–23 (default 9)").setMinValue(0).setMaxValue(23))
        .addStringOption(o => o.setName("timezone").setDescription("Time zone such as America/Chicago (default UTC)").setAutocomplete(true).setMaxLength(64)))
        .addSubcommand(s => s.setName("preview").setDescription("See this week's digest now (only you see it)"))
        .addSubcommand(s => s.setName("disable").setDescription("Stop posting the weekly digest")),
    guildOnly: true,
    userPermissions: [discord_js_1.PermissionFlagsBits.ManageGuild],
    async autocomplete(interaction) {
        await interaction.respond((0, autocomplete_1.rankChoices)(exports.COMMON_TIME_ZONES.map(z => ({ name: z, value: z })), String(interaction.options.getFocused())));
    },
    async execute(interaction) {
        const guild = interaction.guild;
        const sub = interaction.options.getSubcommand();
        const full = await (0, configuration_1.getGuildConfig)(guild.id);
        const cfg = (0, digestLogic_1.normalizeDigestConfig)(full.digest);
        if (sub === "preview") {
            await interaction.deferReply({ flags: discord_js_1.MessageFlags.Ephemeral });
            const data = await (0, digestService_1.previewDigest)(interaction.client, guild.id);
            if (!data)
                return void (await interaction.editReply({ content: "❌ Couldn't build a preview right now. Try again in a minute." }));
            return void (await interaction.editReply({ content: cfg.enabled ? `Posts ${(0, digestLogic_1.describeSchedule)(cfg)}.` : "The digest is off. Turn it on with `/digest setup`.", embeds: [new discord_js_1.EmbedBuilder(data)], allowedMentions: { parse: [] } }));
        }
        if (sub === "disable") {
            if (!cfg.enabled)
                return void (await interaction.reply({ content: "ℹ️ The weekly digest is already off.", flags: discord_js_1.MessageFlags.Ephemeral }));
            const ok = await (0, confirmation_1.requestConfirmation)(interaction, { content: "Stop the weekly staff digest? You can turn it back on with `/digest setup`.", confirmLabel: "Turn off" });
            if (ok !== "confirmed")
                return;
            const next = { ...cfg, enabled: false };
            await (0, configuration_1.updateGuildConfig)(guild.id, { digest: next });
            await (0, digestService_1.ensureDigestTask)(interaction.client, guild.id, next);
            return void (await interaction.editReply({ content: "🛑 Weekly digest turned off.", components: [] }));
        }
        const channel = interaction.options.getChannel("channel");
        if (channel && (0, channels_1.isObfuscatedChannel)(channel))
            return void (await interaction.reply({ content: "❌ Aegis can't see that channel. Give Aegis **View Channel** there, or pick another one.", flags: discord_js_1.MessageFlags.Ephemeral }));
        const tz = interaction.options.getString("timezone")?.trim();
        if (tz && !(0, digestLogic_1.isValidTimeZone)(tz))
            return void (await interaction.reply({ content: `❌ \`${tz.slice(0, 64)}\` isn't a time zone I know. Use one like \`America/Chicago\` or \`UTC\` (the list suggests some).`, flags: discord_js_1.MessageFlags.Ephemeral, allowedMentions: { parse: [] } }));
        const next = (0, digestLogic_1.normalizeDigestConfig)({
            ...cfg, enabled: true,
            channelId: channel?.id ?? cfg.channelId,
            day: interaction.options.getInteger("day") ?? cfg.day,
            hour: interaction.options.getInteger("hour") ?? cfg.hour,
            timezone: tz ?? cfg.timezone,
        });
        if (!next.channelId && !full.loggingChannelId)
            return void (await interaction.reply({ content: "❌ Pick a `channel`, or set a mod log channel first with `/logging setup`.", flags: discord_js_1.MessageFlags.Ephemeral }));
        await (0, configuration_1.updateGuildConfig)(guild.id, { digest: next });
        const at = await (0, digestService_1.ensureDigestTask)(interaction.client, guild.id, next);
        const embed = new discord_js_1.EmbedBuilder().setColor(0x57f287).setTitle("✅ Weekly digest on")
            .setDescription(`Posts ${(0, digestLogic_1.describeSchedule)(next)} in ${next.channelId ? `<#${next.channelId}>` : "the mod log channel"}.${at ? `\nNext: <t:${Math.floor(at.getTime() / 1000)}:F> (<t:${Math.floor(at.getTime() / 1000)}:R>)` : ""}`)
            .setFooter((0, embedStyle_1.footer)("See it now with /digest preview"));
        await interaction.reply({ embeds: [embed], flags: discord_js_1.MessageFlags.Ephemeral });
    },
};
exports.default = exports.command;
