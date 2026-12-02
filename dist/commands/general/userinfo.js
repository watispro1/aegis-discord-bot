"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.command = void 0;
exports.showUserInfo = showUserInfo;
const collectorGuard_1 = require("../../utils/collectorGuard");
const configuration_1 = require("../../services/configuration");
const links_1 = require("../../config/links");
const discord_js_1 = require("discord.js");
const warnings_1 = require("../../services/warnings");
const moderationCases_1 = require("../../services/moderationCases");
const trustScore_1 = require("../../services/trustScore");
const trustService_1 = require("../../services/trustService");
const trustEngine_1 = require("../../services/trustEngine");
const commandAccess_1 = require("../../services/commandAccess");
const infoFormat_1 = require("../../services/infoFormat");
const economyDiscord_1 = require("../../services/economyDiscord");
const userInfoFormat_1 = require("../../services/userInfoFormat");
const embedStyle_1 = require("../../utils/embedStyle");
const safeText_1 = require("../../utils/safeText");
const listPager_1 = require("../../utils/listPager");
const KEY_PERMISSIONS = [
    { flag: discord_js_1.PermissionFlagsBits.Administrator, name: "Administrator" },
    { flag: discord_js_1.PermissionFlagsBits.ManageGuild, name: "Manage Server" },
    { flag: discord_js_1.PermissionFlagsBits.ManageRoles, name: "Manage Roles" },
    { flag: discord_js_1.PermissionFlagsBits.ManageChannels, name: "Manage Channels" },
    { flag: discord_js_1.PermissionFlagsBits.BanMembers, name: "Ban Members" },
    { flag: discord_js_1.PermissionFlagsBits.KickMembers, name: "Kick Members" },
    { flag: discord_js_1.PermissionFlagsBits.ModerateMembers, name: "Moderate Members (Timeout)" },
    { flag: discord_js_1.PermissionFlagsBits.ManageMessages, name: "Manage Messages" },
    { flag: discord_js_1.PermissionFlagsBits.MentionEveryone, name: "Mention Everyone" },
    { flag: discord_js_1.PermissionFlagsBits.ViewAuditLog, name: "View Audit Log" },
];
const STATUS_EMOJI = {
    online: "🟢",
    idle: "🌙",
    dnd: "🔴",
    offline: "⚫",
};
const ACTIVITY_TYPE_LABEL = {
    [discord_js_1.ActivityType.Playing]: "Playing",
    [discord_js_1.ActivityType.Streaming]: "Streaming",
    [discord_js_1.ActivityType.Listening]: "Listening to",
    [discord_js_1.ActivityType.Watching]: "Watching",
    [discord_js_1.ActivityType.Competing]: "Competing in",
    [discord_js_1.ActivityType.Custom]: "",
};
const NO_PINGS = { parse: [] };
/** Profile card for someone who is not (or no longer) in the server; moderators also see ban status and record counts. */
async function showOutsider(interaction, user, viewerIsMod, ephemeral) {
    if (!interaction.deferred)
        await interaction.deferReply(ephemeral ? { flags: discord_js_1.MessageFlags.Ephemeral } : {});
    const full = await user.fetch(true).catch(() => user);
    const embed = new discord_js_1.EmbedBuilder()
        .setColor(full.accentColor ?? embedStyle_1.COLORS.muted)
        .setAuthor({ name: `${user.tag} (${user.id})`, iconURL: user.displayAvatarURL() })
        .setThumbnail(user.displayAvatarURL({ size: 512 }))
        .setDescription("Not a member of this server.")
        .addFields({ name: "📅 Account Created", value: (0, infoFormat_1.dateAndAgo)(user.createdTimestamp), inline: true })
        .setFooter((0, embedStyle_1.footer)(user.bot ? "Bot account" : "User lookup"));
    if (viewerIsMod && interaction.guild) {
        const [ban, cases] = await Promise.all([
            interaction.guild.bans.fetch({ user: user.id, force: false }).catch(() => null),
            (0, moderationCases_1.getModerationCases)(interaction.guildId, user.id, 10).catch(() => []),
        ]);
        embed.addFields({ name: "🔨 Banned", value: ban ? `Yes · ${(0, safeText_1.truncate)(ban.reason ?? "no reason recorded", 200)}` : "No", inline: true }, { name: "📂 Recent Cases", value: cases.length ? (0, userInfoFormat_1.fitRecordLines)(cases.map(userInfoFormat_1.recordLine), 1024) : "None on record", inline: false });
    }
    const row = new discord_js_1.ActionRowBuilder().addComponents(new discord_js_1.ButtonBuilder().setLabel("Avatar").setStyle(discord_js_1.ButtonStyle.Link).setURL(user.displayAvatarURL({ size: 1024 })).setEmoji("🖼️"), ...(viewerIsMod ? [new discord_js_1.ButtonBuilder().setLabel("Cases on dashboard").setStyle(discord_js_1.ButtonStyle.Link).setURL((0, links_1.caseListUrl)(interaction.guildId, user.id)).setEmoji("🧭")] : []));
    await interaction.editReply({ embeds: [embed], components: [row], allowedMentions: NO_PINGS });
}
/**
 * The member profile behind /userinfo and the User Info context menu.
 * Moderators get warnings, cases and the Trust Score in a private reply.
 */
async function showUserInfo(interaction, user, requestedEphemeral = null) {
    const viewerIsMod = (0, commandAccess_1.hasModerationPermissions)(interaction.memberPermissions?.bitfield ?? null);
    const ephemeral = (0, userInfoFormat_1.userInfoEphemeral)({ viewerIsMod, contextMenu: interaction.isUserContextMenuCommand(), requested: requestedEphemeral });
    const member = await interaction.guild?.members.fetch(user.id).catch(() => null);
    if (!member) {
        await showOutsider(interaction, user, viewerIsMod, ephemeral);
        return;
    }
    // Moderators get several lookups (warnings, cases, Trust Score): defer so a slow
    // database never runs past Discord's 3-second reply window.
    if (!interaction.deferred)
        await interaction.deferReply(ephemeral ? { flags: discord_js_1.MessageFlags.Ephemeral } : {});
    const [warnings, cases, balance] = await Promise.all([
        viewerIsMod ? (0, warnings_1.getWarningsForUser)(interaction.guildId, user.id).catch(() => []) : Promise.resolve([]),
        viewerIsMod ? (0, moderationCases_1.getModerationCases)(interaction.guildId, user.id, 15).catch(() => []) : Promise.resolve([]),
        user.bot ? Promise.resolve(null) : (0, economyDiscord_1.balanceSummary)(interaction.guildId, user.id).catch(() => null),
    ]);
    const roles = member.roles.cache
        .filter((role) => role.id !== interaction.guildId)
        .sort((left, right) => right.position - left.position)
        .map((role) => role.toString());
    const shownRoles = roles.slice(0, 8).join(" ") || "None";
    const extraRoles = roles.length > 8 ? ` +${roles.length - 8} more` : "";
    const userKeyPerms = KEY_PERMISSIONS.filter((p) => member.permissions.has(p.flag)).map((p) => p.name);
    const permsText = userKeyPerms.length > 0 ? userKeyPerms.slice(0, 5).join(", ") + (userKeyPerms.length > 5 ? ` +${userKeyPerms.length - 5}` : "") : "Standard Member";
    const presence = member.presence;
    const statusKey = presence?.status ?? "offline";
    const activity = presence?.activities?.[0];
    let activityText = "No current activity";
    if (activity) {
        const typeLabel = ACTIVITY_TYPE_LABEL[activity.type] ?? "";
        activityText = activity.type === discord_js_1.ActivityType.Custom ? (activity.state ?? activity.name) : `${typeLabel} **${activity.name}**`;
    }
    const badges = [];
    if (member.id === interaction.guild?.ownerId)
        badges.push("👑 Server Owner");
    if (user.bot)
        badges.push("🤖 Bot");
    if (member.premiumSinceTimestamp)
        badges.push("💎 Server Booster");
    if (member.pending)
        badges.push("🚪 Pending screening");
    if (userKeyPerms.includes("Administrator"))
        badges.push("🛡️ Admin");
    else if (userKeyPerms.includes("Moderate Members (Timeout)") || userKeyPerms.includes("Manage Messages"))
        badges.push("⚔️ Moderator");
    const nick = member.nickname ? ` · nickname **${(0, safeText_1.truncate)(member.nickname, 64)}**` : "";
    const embed = new discord_js_1.EmbedBuilder()
        .setColor(member.displayColor || embedStyle_1.COLORS.brand)
        .setAuthor({ name: `${user.tag} (${user.id})`, iconURL: user.displayAvatarURL() })
        .setThumbnail(member.displayAvatarURL({ size: 512, forceStatic: false }))
        .setDescription(`<@${user.id}>${nick}${badges.length ? `\n${badges.join(" · ")}` : ""}`)
        .addFields({ name: "🏷️ Status", value: `${STATUS_EMOJI[statusKey] ?? "⚫"} ${statusKey.charAt(0).toUpperCase() + statusKey.slice(1)}`, inline: true }, { name: "📅 Account Created", value: (0, infoFormat_1.dateAndAgo)(user.createdTimestamp), inline: true }, { name: "📥 Joined Server", value: member.joinedTimestamp ? (0, infoFormat_1.dateAndAgo)(member.joinedTimestamp) : "Unknown", inline: true }, { name: "💎 Booster Since", value: member.premiumSinceTimestamp ? `<t:${Math.floor(member.premiumSinceTimestamp / 1000)}:R>` : "Not boosting", inline: true }, { name: "⬆️ Highest Role", value: member.roles.highest.id === interaction.guildId ? "None" : member.roles.highest.toString(), inline: true }, { name: "🎮 Activity", value: (0, safeText_1.truncate)(activityText, 1024), inline: false }, { name: "🔑 Key Permissions", value: permsText, inline: false }, { name: `🎭 Roles (${roles.length})`, value: `${shownRoles}${extraRoles}`.slice(0, 1024), inline: false })
        .setFooter((0, embedStyle_1.footer)(user.bot ? "Bot account" : "Member profile"))
        .setTimestamp();
    const timedOut = (0, infoFormat_1.timeoutLine)(member.communicationDisabledUntilTimestamp);
    if (timedOut)
        embed.addFields({ name: "⏳ Timeout", value: timedOut, inline: true });
    if (balance)
        embed.addFields({ name: "💰 Balance", value: balance, inline: true });
    if (viewerIsMod) {
        // Trust Score v2 (same engine as /trust user); a lookup failure leaves the field out.
        const trustConfig = (0, trustEngine_1.normalizeTrustConfig)((await (0, configuration_1.getGuildConfig)(interaction.guildId).catch(() => null))?.trust);
        const trust = await (0, trustService_1.getMemberTrust)((0, trustService_1.subjectFromMember)(member), { preset: trustConfig.preset }).catch(() => null);
        embed.addFields({ name: "⚠️ Warnings", value: (0, userInfoFormat_1.warningSummary)(warnings), inline: true }, { name: "📂 Cases", value: `**${cases.filter(c => c.action !== "warn").length}** recent`, inline: true }, ...(trust ? [{ name: "🧠 Trust Score", value: `**${trust.score}**/100 · ${trust.bandLabel}\n${(0, trustScore_1.scoreBar)(trust.score)}\nDetails: \`/trust user\``, inline: true }] : []));
    }
    const rows = [];
    const ids = { warns: `userinfo_warns_${interaction.id}`, cases: `userinfo_cases_${interaction.id}`, roles: `userinfo_roles_${interaction.id}`, perms: `userinfo_perms_${interaction.id}` };
    if (viewerIsMod) {
        rows.push(new discord_js_1.ActionRowBuilder().addComponents(new discord_js_1.ButtonBuilder().setCustomId(ids.warns).setLabel(`Warnings (${warnings.length})`).setStyle(discord_js_1.ButtonStyle.Secondary).setEmoji("📜").setDisabled(warnings.length === 0), new discord_js_1.ButtonBuilder().setCustomId(ids.cases).setLabel("Mod Cases").setStyle(discord_js_1.ButtonStyle.Secondary).setEmoji("📂").setDisabled(cases.length === 0), 
        // The dashboard's member page: cases, warnings, notes and quick actions in one place.
        new discord_js_1.ButtonBuilder().setLabel("Member page").setStyle(discord_js_1.ButtonStyle.Link).setURL((0, links_1.memberPageUrl)(interaction.guildId, user.id)).setEmoji("🧭")));
    }
    rows.push(new discord_js_1.ActionRowBuilder().addComponents(new discord_js_1.ButtonBuilder().setCustomId(ids.roles).setLabel("All Roles").setStyle(discord_js_1.ButtonStyle.Secondary).setEmoji("🎭").setDisabled(roles.length === 0), new discord_js_1.ButtonBuilder().setCustomId(ids.perms).setLabel("Permissions").setStyle(discord_js_1.ButtonStyle.Secondary).setEmoji("🔑"), new discord_js_1.ButtonBuilder().setLabel("Avatar").setStyle(discord_js_1.ButtonStyle.Link).setURL(member.displayAvatarURL({ size: 1024, forceStatic: false })).setEmoji("🖼️")));
    const sent = await interaction.editReply({ embeds: [embed], components: rows, allowedMentions: NO_PINGS });
    const collector = sent.createMessageComponentCollector({
        componentType: discord_js_1.ComponentType.Button,
        idle: 120_000,
        filter: (i) => Object.values(ids).includes(i.customId),
    });
    const recordList = (title, lines) => ({
        title, lines, perPage: 8, color: embedStyle_1.COLORS.warn, ephemeral: true,
        note: "Copy an ID into /case view for the full record · /case user lists them all",
    });
    collector.on("collect", (i) => (0, collectorGuard_1.guardCollect)("userinfo", i, async () => {
        const isModRecord = i.customId === ids.warns || i.customId === ids.cases;
        if (isModRecord && !(0, commandAccess_1.hasModerationPermissions)(i.memberPermissions?.bitfield ?? null)) {
            await i.reply({ content: "❌ Moderation records are only visible to moderators.", flags: discord_js_1.MessageFlags.Ephemeral });
            return;
        }
        const tag = (0, safeText_1.truncate)(user.tag, 80);
        if (i.customId === ids.warns) {
            await (0, listPager_1.replyPagedList)(i, recordList(`📜 Active warnings for ${tag} (${warnings.length})`, warnings.map((w) => (0, userInfoFormat_1.recordLine)({ ...w, action: "warn" }))));
        }
        else if (i.customId === ids.cases) {
            await (0, listPager_1.replyPagedList)(i, recordList(`📂 Recent cases for ${tag}`, cases.map(userInfoFormat_1.recordLine)));
        }
        else if (i.customId === ids.roles) {
            await (0, listPager_1.replyPagedList)(i, { title: `🎭 Roles for ${tag} (${roles.length})`, lines: roles, perPage: 25, color: member.displayColor || embedStyle_1.COLORS.brand, ephemeral: true, note: "Highest first" });
        }
        else if (i.customId === ids.perms) {
            const all = member.permissions.toArray().map((p) => p.replace(/([a-z])([A-Z])/g, "$1 $2"));
            const e = new discord_js_1.EmbedBuilder().setColor(embedStyle_1.COLORS.brand).setTitle(`🔑 Permissions for ${tag}`)
                .setDescription((0, safeText_1.truncate)(member.permissions.has(discord_js_1.PermissionFlagsBits.Administrator) ? "**Administrator**: every permission, in every channel." : all.join(", ") || "None", 4000))
                .setFooter((0, embedStyle_1.footer)("Server-wide permissions; channel overrides can add or remove some"));
            await i.reply({ embeds: [e], flags: discord_js_1.MessageFlags.Ephemeral });
        }
    }));
    collector.on("end", async () => {
        await interaction.editReply({ components: rows.map(r => new discord_js_1.ActionRowBuilder().addComponents(r.components.filter(b => "url" in b.data && b.data.url))).filter(r => r.components.length) }).catch(() => null);
    });
}
exports.command = {
    data: new discord_js_1.SlashCommandBuilder()
        .setName("userinfo")
        .setDescription("View a member's profile, roles, permissions and (for staff) moderation record.")
        .addUserOption((option) => option.setName("user").setDescription("The member or user to look up (defaults to you)").setRequired(false))
        .addBooleanOption((option) => option.setName("private").setDescription("Only you can see the reply (always on for staff views)").setRequired(false)),
    guildOnly: true,
    botPermissions: ["EmbedLinks"],
    cooldownMs: 2000,
    execute: async (interaction) => {
        const user = interaction.options.getUser("user") ?? interaction.user;
        await showUserInfo(interaction, user, interaction.options.getBoolean("private"));
    },
};
exports.default = exports.command;
