"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.command = exports.ROLEINFO_FULL_FETCH_MAX = void 0;
const discord_js_1 = require("discord.js");
const lookupFormat_1 = require("../../services/lookupFormat");
const infoFormat_1 = require("../../services/infoFormat");
const safeText_1 = require("../../utils/safeText");
const infoAccess_1 = require("../../services/infoAccess");
const roleDetails_1 = require("../../services/roleDetails");
const listPager_1 = require("../../utils/listPager");
const collectorGuard_1 = require("../../utils/collectorGuard");
const embedStyle_1 = require("../../utils/embedStyle");
/** Above this many members, Aegis lists only the members it already has loaded instead of fetching everyone. */
exports.ROLEINFO_FULL_FETCH_MAX = 5_000;
async function roleMembers(guild, role) {
    let partial = guild.memberCount > exports.ROLEINFO_FULL_FETCH_MAX;
    if (!partial)
        await guild.members.fetch({ time: 10_000 }).catch(() => { partial = true; });
    const list = (0, roleDetails_1.sortMembersForList)(role.members.map(m => ({ id: m.id, tag: m.user.tag, bot: m.user.bot })));
    return { list, partial };
}
exports.command = {
    data: new discord_js_1.SlashCommandBuilder()
        .setName("roleinfo")
        .setDescription("Show a role's colour, position, members, permissions and whether Aegis can assign it.")
        .addRoleOption(o => o.setName("role").setDescription("The role to look up (type to search)").setRequired(true))
        .addBooleanOption(o => o.setName("ephemeral").setDescription("Only show the response to you (default: false)")),
    guildOnly: true,
    cooldownMs: 2000,
    async execute(interaction) {
        const guild = interaction.guild;
        const picked = interaction.options.getRole("role", true);
        const role = guild.roles.cache.get(picked.id) ?? await guild.roles.fetch(picked.id).catch(() => null);
        if (!role) {
            await interaction.reply({ content: "❌ I couldn't find that role in this server.", flags: discord_js_1.MessageFlags.Ephemeral });
            return;
        }
        const ephemeral = interaction.options.getBoolean("ephemeral") ?? false;
        const isEveryone = role.id === guild.id;
        const perms = (0, lookupFormat_1.notablePermissions)(role.permissions.bitfield);
        const highest = guild.roles.highest;
        const botMember = guild.members.me;
        const assignLabel = (0, infoAccess_1.roleAssignLabel)({
            isEveryone,
            managed: role.managed,
            rolePosition: role.position,
            botHighestPosition: botMember ? botMember.roles.highest.position : null,
            botHasManageRoles: botMember ? botMember.permissions.has("ManageRoles") : false,
        });
        const embed = new discord_js_1.EmbedBuilder()
            .setColor(role.color || embedStyle_1.COLORS.muted)
            .setTitle(`Role: ${(0, safeText_1.truncate)(role.name, 200)}`)
            .setDescription(isEveryone ? "@everyone" : `<@&${role.id}> · ${(0, roleDetails_1.roleKind)(role.tags, isEveryone)}`)
            .addFields({ name: "ID", value: `\`${role.id}\``, inline: true }, { name: "Colour", value: (0, lookupFormat_1.colorHex)(role.color), inline: true }, { name: "Position", value: `${role.position} of ${Math.max(0, highest.position)}`, inline: true }, { name: "Members", value: (0, lookupFormat_1.roleMemberCount)(role.members.size, isEveryone, guild.memberCount), inline: true }, { name: "Shown separately", value: (0, lookupFormat_1.yesNo)(role.hoist), inline: true }, { name: "Mentionable", value: (0, lookupFormat_1.yesNo)(role.mentionable), inline: true }, { name: "Managed", value: role.managed ? "Yes (by an integration or bot)" : "No", inline: true }, { name: "Bot can assign", value: assignLabel, inline: true }, { name: "Created", value: (0, infoFormat_1.dateAndAgo)(role.createdTimestamp), inline: true }, { name: "Notable permissions", value: perms.length ? (0, safeText_1.truncate)(perms.join(", "), 1024) : "None", inline: false })
            .setFooter((0, embedStyle_1.footer)(`Buttons: full permission list and members${role.managed ? " · managed roles are given by their integration" : ""}`));
        const icon = role.iconURL({ size: 256 });
        if (icon)
            embed.setThumbnail(icon);
        else if (role.unicodeEmoji)
            embed.addFields({ name: "Icon", value: role.unicodeEmoji, inline: true });
        const ids = { perms: `roleinfo_perms_${interaction.id}`, members: `roleinfo_members_${interaction.id}` };
        const row = new discord_js_1.ActionRowBuilder().addComponents(new discord_js_1.ButtonBuilder().setCustomId(ids.perms).setLabel("All permissions").setEmoji("🔑").setStyle(discord_js_1.ButtonStyle.Secondary), new discord_js_1.ButtonBuilder().setCustomId(ids.members).setLabel(isEveryone ? "Members" : `Members (${role.members.size.toLocaleString("en-US")}${guild.memberCount > guild.members.cache.size ? "+" : ""})`).setEmoji("👥").setStyle(discord_js_1.ButtonStyle.Secondary).setDisabled(isEveryone));
        const response = await interaction.reply({
            embeds: [embed], components: [row], allowedMentions: { parse: [] }, withResponse: true,
            ...(ephemeral ? { flags: discord_js_1.MessageFlags.Ephemeral } : {}),
        });
        const message = response.resource?.message;
        if (!message)
            return;
        const collector = message.createMessageComponentCollector({
            componentType: discord_js_1.ComponentType.Button,
            idle: 120_000,
            filter: (i) => i.customId === ids.perms || i.customId === ids.members,
        });
        collector.on("collect", (i) => (0, collectorGuard_1.guardCollect)("roleinfo", i, async () => {
            if (i.customId === ids.perms) {
                const permEmbed = new discord_js_1.EmbedBuilder()
                    .setColor(role.color || embedStyle_1.COLORS.muted)
                    .setTitle(`🔑 Permissions: ${(0, safeText_1.truncate)(role.name, 200)}`)
                    .setDescription((0, roleDetails_1.permissionsText)(role.permissions.bitfield))
                    .setFooter((0, embedStyle_1.footer)());
                await i.reply({ embeds: [permEmbed], flags: discord_js_1.MessageFlags.Ephemeral });
                return;
            }
            await i.deferReply({ flags: discord_js_1.MessageFlags.Ephemeral });
            const { list, partial } = await roleMembers(guild, role);
            await (0, listPager_1.replyPagedList)(i, {
                title: `👥 ${(0, safeText_1.truncate)(role.name, 180)} · ${list.length.toLocaleString("en-US")} member${list.length === 1 ? "" : "s"}`,
                lines: list.map(roleDetails_1.memberLine),
                empty: "Nobody has this role.",
                perPage: 20,
                color: role.color || embedStyle_1.COLORS.muted,
                note: partial ? "Large server: only members Aegis has loaded are listed" : undefined,
                ephemeral: true,
            });
        }));
        collector.on("end", () => {
            row.components.forEach(c => c.setDisabled(true));
            interaction.editReply({ components: [row] }).catch(() => null);
        });
    },
};
exports.default = exports.command;
