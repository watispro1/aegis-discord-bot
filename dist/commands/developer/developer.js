"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.command = void 0;
exports.commandFields = commandFields;
const discord_js_1 = require("discord.js");
const env_1 = require("../../config/env");
const loader_1 = require("../loader");
const contextMenus_1 = require("../contextMenus");
const listPager_1 = require("../../utils/listPager");
const aegisMirror_1 = require("../../services/aegisMirror");
const premiumGrant_1 = require("./parts/premiumGrant");
const automodStats_1 = require("./parts/automodStats");
const announceRelease_1 = require("./parts/announceRelease");
/** Category fields for /developer commands, each kept inside Discord's 1024-character field limit. Pure. */
function commandFields(byCategory) {
    return [...byCategory].sort(([a], [b]) => a.localeCompare(b)).slice(0, 24).map(([category, names]) => {
        const sorted = [...names].sort();
        let value = "";
        let shown = 0;
        for (const n of sorted) {
            const next = value ? `${value}, ${n}` : n;
            if (next.length > 1000)
                break;
            value = next;
            shown++;
        }
        if (shown < sorted.length)
            value += ` +${sorted.length - shown} more`;
        return { name: `${category[0].toUpperCase()}${category.slice(1)} (${sorted.length})`, value: value || "—", inline: false };
    });
}
exports.command = {
    data: new discord_js_1.SlashCommandBuilder()
        .setName("developer")
        .setDescription("Bot owner tools: stats, servers, commands, AutoMod rule count, Premium alpha and release posts.")
        .addSubcommand(sub => sub.setName("stats").setDescription("Memory, uptime, ping and cache sizes (bot owners only)"))
        .addSubcommand(sub => sub.setName("guilds").setDescription("Every server Aegis is in, largest first, a page at a time"))
        .addSubcommand(sub => sub.setName("commands").setDescription("Slash commands and context menus loaded right now"))
        .addSubcommand(premiumGrant_1.premiumGrantSubcommand)
        .addSubcommand(premiumGrant_1.premiumRevokeSubcommand)
        .addSubcommand(automodStats_1.automodStatsSubcommand)
        .addSubcommand(announceRelease_1.announceReleaseSubcommand),
    execute: async (interaction) => {
        if (!env_1.BOT_OWNER_IDS.has(interaction.user.id)) {
            return interaction.reply({ content: "❌ You do not have permission to use developer commands.", flags: discord_js_1.MessageFlags.Ephemeral });
        }
        const sub = interaction.options.getSubcommand();
        if (await (0, premiumGrant_1.handlePremiumGrant)(interaction, sub))
            return;
        if (sub === "automod-stats")
            return (0, automodStats_1.handleAutomodStats)(interaction);
        if (sub === "announce-release")
            return (0, announceRelease_1.handleAnnounceRelease)(interaction);
        if (sub === "stats") {
            const mem = process.memoryUsage();
            const uptimeSecs = Math.floor(process.uptime());
            const days = Math.floor(uptimeSecs / 86400);
            const hours = Math.floor((uptimeSecs % 86400) / 3600);
            const minutes = Math.floor((uptimeSecs % 3600) / 60);
            const seconds = uptimeSecs % 60;
            const embed = new discord_js_1.EmbedBuilder()
                .setColor(0xED4245)
                .setTitle("🔧 Developer Stats")
                .addFields({ name: "Heap Total", value: `\`${(mem.heapTotal / 1024 / 1024).toFixed(2)} MB\``, inline: true }, { name: "Heap Used", value: `\`${(mem.heapUsed / 1024 / 1024).toFixed(2)} MB\``, inline: true }, { name: "RSS", value: `\`${(mem.rss / 1024 / 1024).toFixed(2)} MB\``, inline: true }, { name: "External", value: `\`${(mem.external / 1024 / 1024).toFixed(2)} MB\``, inline: true }, { name: "Node.js", value: `\`${process.version}\``, inline: true }, { name: "Platform", value: `\`${process.platform} ${process.arch}\``, inline: true }, { name: "Uptime", value: `\`${days}d ${hours}h ${minutes}m ${seconds}s\``, inline: false }, { name: "Guilds", value: `\`${interaction.client.guilds.cache.size}\``, inline: true }, { name: "Commands", value: `\`${loader_1.commands.size}\` + \`${contextMenus_1.contextMenus.size}\` menus`, inline: true }, { name: "Gateway ping", value: `\`${Math.round(interaction.client.ws.ping)}ms\``, inline: true }, { name: "Cached users", value: `\`${interaction.client.users.cache.size}\``, inline: true }, { name: "Started", value: `<t:${Math.floor((Date.now() - uptimeSecs * 1000) / 1000)}:R>`, inline: true }, { name: "AegisDB mirror", value: (0, aegisMirror_1.describeMirrorHealth)(), inline: false })
                .setTimestamp();
            return interaction.reply({ embeds: [embed], flags: discord_js_1.MessageFlags.Ephemeral });
        }
        if (sub === "guilds") {
            const guilds = [...interaction.client.guilds.cache.values()].sort((x, y) => y.memberCount - x.memberCount);
            const members = guilds.reduce((n, g) => n + g.memberCount, 0);
            await (0, listPager_1.replyPagedList)(interaction, {
                title: `🌐 Guild List (${guilds.length} total)`,
                lines: guilds.map((g, i) => `${i + 1}. \`${g.id}\` — **${g.name.replace(/[*_`~|]/g, "")}** (${g.memberCount.toLocaleString("en-US")} members)`),
                empty: "No guilds cached.",
                header: `${members.toLocaleString("en-US")} members in total`,
                perPage: 20,
                ephemeral: true,
            });
            return;
        }
        if (sub === "commands") {
            const byCategory = new Map();
            for (const [name, cmd] of loader_1.commands) {
                const cat = cmd.category ?? "unknown";
                if (!byCategory.has(cat))
                    byCategory.set(cat, []);
                byCategory.get(cat).push(`\`/${name}\``);
            }
            const embed = new discord_js_1.EmbedBuilder()
                .setColor(0x57F287)
                .setTitle(`📋 Loaded Commands (${loader_1.commands.size} total)`)
                .setTimestamp();
            embed.addFields(...commandFields(byCategory));
            embed.setFooter({ text: `Context menus: ${[...contextMenus_1.contextMenus.keys()].join(", ")}`.slice(0, 2048) });
            return interaction.reply({ embeds: [embed], flags: discord_js_1.MessageFlags.Ephemeral });
        }
    },
};
exports.default = exports.command;
