"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.automodStatsSubcommand = void 0;
exports.statsLines = statsLines;
exports.handleAutomodStats = handleAutomodStats;
/**
 * /developer automod-stats: how many Discord AutoMod rules Aegis has created
 * across every server, toward the 100 Discord's "Uses AutoMod" badge needs.
 * Owner-only like the rest of /developer (checked in developer.ts).
 */
const discord_js_1 = require("discord.js");
const status_1 = require("../../../services/discordAutomod/status");
const listPager_1 = require("../../../utils/listPager");
const automodStatsSubcommand = (sub) => sub.setName("automod-stats").setDescription("Discord AutoMod rules Aegis made, per server, toward the AutoMod badge");
exports.automodStatsSubcommand = automodStatsSubcommand;
/** One line per server, most rules first. Pure. */
function statsLines(rows) {
    return [...rows]
        .sort((a, b) => (b.count ?? -1) - (a.count ?? -1))
        .map(r => `\`${r.guildId}\` **${r.name.replace(/[*_`~|]/g, "").slice(0, 60)}**: ${r.count ?? "?"}${r.note ? ` (${r.note})` : ""}`);
}
async function handleAutomodStats(interaction) {
    await interaction.deferReply({ flags: discord_js_1.MessageFlags.Ephemeral });
    const rows = await (0, status_1.countAegisRules)(interaction.client);
    const s = (0, status_1.summarizeCounts)(rows);
    await (0, listPager_1.replyPagedList)(interaction, {
        title: `🛡️ Aegis AutoMod rules: ${s.total}`,
        lines: statsLines(rows),
        empty: "Aegis isn't in any servers.",
        header: `${s.progress}\n${s.servers} server(s) with rules · ${s.unreadable} couldn't be read (Aegis lacks Manage Server there).`,
        perPage: 20,
        ephemeral: true,
    });
}
