"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.command = void 0;
const collectorGuard_1 = require("../../utils/collectorGuard");
const discord_js_1 = require("discord.js");
const channels_1 = require("../../utils/channels");
const infoFormat_1 = require("../../services/infoFormat");
const serverInfoExtras_1 = require("../../services/serverInfoExtras");
const listPager_1 = require("../../utils/listPager");
const embedStyle_1 = require("../../utils/embedStyle");
const safeText_1 = require("../../utils/safeText");
const serverLists_1 = require("../shared/serverLists");
exports.command = {
    data: new discord_js_1.SlashCommandBuilder()
        .setName("serverinfo")
        .setDescription("Server stats: owner, members, boosts and settings, with role, channel, emoji and sticker lists.")
        .addBooleanOption(o => o.setName("ephemeral").setDescription("Only show the response to you (default: false)").setRequired(false)),
    guildOnly: true,
    botPermissions: ["EmbedLinks"],
    execute: async (interaction) => {
        const guild = interaction.guild;
        // Owner, emoji and sticker fetches can be slow on big servers: defer first, fetch in parallel.
        await interaction.deferReply({ flags: interaction.options.getBoolean("ephemeral") ? discord_js_1.MessageFlags.Ephemeral : undefined });
        const [owner, emojis, stickers] = await Promise.all([
            guild.fetchOwner().catch(() => null),
            guild.emojis.fetch().catch(() => null),
            guild.stickers.fetch().catch(() => null),
        ]);
        // Channels Discord has hidden from Aegis (obfuscated) are left out of the counts.
        const channels = guild.channels.cache.filter(c => !(0, channels_1.isObfuscatedChannel)(c));
        const count = (...types) => channels.filter(c => types.includes(c.type)).size;
        const textChannels = count(discord_js_1.ChannelType.GuildText, discord_js_1.ChannelType.GuildAnnouncement);
        const voiceChannels = count(discord_js_1.ChannelType.GuildVoice, discord_js_1.ChannelType.GuildStageVoice);
        const categories = count(discord_js_1.ChannelType.GuildCategory);
        const forumChannels = count(discord_js_1.ChannelType.GuildForum, discord_js_1.ChannelType.GuildMedia);
        const threads = count(discord_js_1.ChannelType.PublicThread, discord_js_1.ChannelType.PrivateThread, discord_js_1.ChannelType.AnnouncementThread);
        const members = guild.members.cache;
        const bots = members.filter(m => m.user.bot).size;
        const breakdown = (0, serverInfoExtras_1.memberBreakdown)(guild.memberCount, { humans: members.size - bots, bots });
        const tier = guild.premiumTier;
        const perks = serverInfoExtras_1.TIER_PERKS[tier] ?? serverInfoExtras_1.TIER_PERKS[0];
        const animatedEmojis = emojis?.filter(e => e.animated).size ?? 0;
        const features = (0, serverInfoExtras_1.featureNames)(guild.features);
        const roleCount = Math.max(0, guild.roles.cache.size - 1);
        const notable = [
            guild.rulesChannelId ? `Rules: <#${guild.rulesChannelId}>` : null,
            guild.systemChannelId ? `System: <#${guild.systemChannelId}>` : null,
            guild.publicUpdatesChannelId ? `Updates: <#${guild.publicUpdatesChannelId}>` : null,
            guild.afkChannelId ? `AFK: <#${guild.afkChannelId}> (${Math.round(guild.afkTimeout / 60)} min)` : null,
        ].filter(Boolean).join("\n");
        const embed = new discord_js_1.EmbedBuilder()
            .setColor(embedStyle_1.COLORS.brand)
            .setTitle(`🛡️ ${guild.name}`)
            .setThumbnail(guild.iconURL({ size: 512, forceStatic: false }))
            .addFields({ name: "👑 Server Owner", value: owner ? `${owner.user.tag} (<@${owner.id}>)` : "Unavailable", inline: true }, { name: "🆔 Server ID", value: `\`${guild.id}\``, inline: true }, { name: "📅 Created", value: (0, infoFormat_1.dateAndAgo)(guild.createdTimestamp), inline: true }, { name: "👥 Members", value: breakdown, inline: true }, { name: "💎 Server Boosts", value: (0, serverInfoExtras_1.boostProgress)(tier, guild.premiumSubscriptionCount ?? 0), inline: true }, { name: "📦 Level perks", value: `Uploads ${perks.upload} · Audio ${perks.bitrate}`, inline: true }, { name: "🔒 Verification", value: infoFormat_1.VERIFICATION_LEVELS[guild.verificationLevel] ?? `Level ${guild.verificationLevel}`, inline: true }, { name: "🛡️ Content Filter", value: infoFormat_1.EXPLICIT_FILTER_LEVELS[guild.explicitContentFilter] ?? "Default", inline: true }, { name: "🌐 Locale", value: guild.preferredLocale ?? "—", inline: true }, {
            name: "💬 Channels",
            value: `Text: **${textChannels}** | Voice: **${voiceChannels}** | Forums: **${forumChannels}** | Categories: **${categories}** | Active threads: **${threads}**`,
            inline: false,
        }, {
            name: "🎨 Assets & Customization",
            value: `Roles: **${roleCount}** | ${(0, serverInfoExtras_1.assetSlots)(tier, { total: emojis?.size ?? 0, animated: animatedEmojis }, stickers?.size ?? 0)}`,
            inline: false,
        })
            .setFooter((0, embedStyle_1.footer)(`Requested by ${interaction.user.tag}`))
            .setTimestamp();
        if (guild.description)
            embed.setDescription((0, safeText_1.truncate)(guild.description, 300));
        if (notable)
            embed.addFields({ name: "📌 Key channels", value: notable, inline: false });
        if (guild.vanityURLCode)
            embed.addFields({ name: "🔗 Vanity invite", value: `discord.gg/${guild.vanityURLCode}`, inline: true });
        if (features.length)
            embed.addFields({ name: `✨ Features (${features.length})`, value: (0, safeText_1.truncate)(features.join(" · "), 1024), inline: false });
        const bannerUrl = guild.bannerURL({ size: 1024 });
        if (bannerUrl)
            embed.setImage(bannerUrl);
        const linkButtons = [];
        const iconUrl = guild.iconURL({ size: 1024, forceStatic: false });
        if (iconUrl)
            linkButtons.push(new discord_js_1.ButtonBuilder().setLabel("Icon").setStyle(discord_js_1.ButtonStyle.Link).setURL(iconUrl).setEmoji("🖼️"));
        if (bannerUrl)
            linkButtons.push(new discord_js_1.ButtonBuilder().setLabel("Banner").setStyle(discord_js_1.ButtonStyle.Link).setURL(bannerUrl).setEmoji("🏳️"));
        const listRow = new discord_js_1.ActionRowBuilder().addComponents(new discord_js_1.ButtonBuilder().setCustomId("serverinfo_roles").setLabel(`Roles (${roleCount})`).setStyle(discord_js_1.ButtonStyle.Secondary).setEmoji("🎨"), new discord_js_1.ButtonBuilder().setCustomId("serverinfo_emojis").setLabel(`Emojis (${emojis?.size ?? 0})`).setStyle(discord_js_1.ButtonStyle.Secondary).setEmoji("😀").setDisabled(!emojis?.size), new discord_js_1.ButtonBuilder().setCustomId("serverinfo_stickers").setLabel(`Stickers (${stickers?.size ?? 0})`).setStyle(discord_js_1.ButtonStyle.Secondary).setEmoji("🏷️").setDisabled(!stickers?.size), new discord_js_1.ButtonBuilder().setCustomId("serverinfo_channels").setLabel(`Channels (${channels.size})`).setStyle(discord_js_1.ButtonStyle.Secondary).setEmoji("💬"), new discord_js_1.ButtonBuilder().setCustomId("serverinfo_security").setLabel("Security").setStyle(discord_js_1.ButtonStyle.Secondary).setEmoji("🔒"));
        const rows = [listRow, ...(linkButtons.length ? [new discord_js_1.ActionRowBuilder().addComponents(...linkButtons)] : [])];
        const sent = await interaction.editReply({ embeds: [embed], components: rows, allowedMentions: { parse: [] } });
        const collector = sent.createMessageComponentCollector({ componentType: discord_js_1.ComponentType.Button, idle: 120_000 });
        collector.on("collect", (i) => (0, collectorGuard_1.guardCollect)("serverinfo", i, async () => {
            if (i.customId === "serverinfo_channels") {
                // The channel tree the member can see, by category, paged.
                const visible = channels.filter(c => !("permissionsFor" in c) || c.permissionsFor(i.user.id)?.has("ViewChannel") !== false);
                await (0, listPager_1.replyPagedList)(i, {
                    title: `💬 Channels in ${(0, safeText_1.truncate)(guild.name, 200)} (${visible.size})`,
                    header: `Text **${textChannels}** · Voice **${voiceChannels}** · Forums **${forumChannels}** · Categories **${categories}** · Active threads **${threads}**`,
                    lines: (0, serverLists_1.channelTreeLines)(visible.map(c => ({ id: c.id, name: c.name, type: c.type, parentId: c.parentId, position: "position" in c ? c.position : 0 }))),
                    perPage: 25,
                    empty: "No channels you can see.",
                    ephemeral: true,
                });
            }
            else if (i.customId === "serverinfo_stickers") {
                const list = [...(stickers?.values() ?? [])].sort((a, b) => a.name.localeCompare(b.name));
                await (0, listPager_1.replyPagedList)(i, {
                    title: `🏷️ Stickers in ${(0, safeText_1.truncate)(guild.name, 200)} (${list.length})`,
                    lines: list.map(st => (0, serverLists_1.stickerLine)(st)),
                    perPage: 15,
                    empty: "No custom stickers.",
                    ephemeral: true,
                });
            }
            else if (i.customId === "serverinfo_roles") {
                const roles = guild.roles.cache
                    .filter(r => r.id !== guild.id)
                    .sort((a, b) => b.position - a.position)
                    .map(r => ({ id: r.id, name: r.name, members: r.members.size, managed: r.managed }));
                await (0, listPager_1.replyPagedList)(i, {
                    title: `🎨 Roles in ${(0, safeText_1.truncate)(guild.name, 200)} (${roles.length})`,
                    header: "Highest first. Member counts include only members Aegis has loaded.",
                    lines: roles.map(serverInfoExtras_1.roleListLine),
                    empty: "This server has no roles besides @everyone.",
                    ephemeral: true,
                });
            }
            else if (i.customId === "serverinfo_emojis") {
                const list = [...(emojis?.values() ?? [])].sort((a, b) => (a.name ?? "").localeCompare(b.name ?? ""));
                await (0, listPager_1.replyPagedList)(i, {
                    title: `😀 Emojis in ${(0, safeText_1.truncate)(guild.name, 200)} (${list.length})`,
                    lines: list.map(e => (0, serverInfoExtras_1.emojiListLine)(e)),
                    perPage: 25,
                    empty: "No custom emojis.",
                    ephemeral: true,
                });
            }
            else if (i.customId === "serverinfo_security") {
                await i.reply({ content: (0, infoFormat_1.serverSecurityText)(guild), flags: discord_js_1.MessageFlags.Ephemeral });
            }
        }));
        collector.on("end", async () => {
            await interaction.editReply({ components: rows.slice(1) }).catch(() => null);
        });
    },
};
exports.default = exports.command;
