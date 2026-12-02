"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.CASE_SEARCH_PER_PAGE = exports.CASE_SEARCH_LIMIT = exports.CASE_SEARCH_ACTIONS = void 0;
exports.addCaseSearchSubcommand = addCaseSearchSubcommand;
exports.parseWhen = parseWhen;
exports.caseSearchMatch = caseSearchMatch;
exports.caseSearchLine = caseSearchLine;
exports.runCaseSearch = runCaseSearch;
/**
 * /case search: find cases and warnings by member, moderator, action, reason
 * text and date range. Shows the newest matches with the total, and points at
 * the dashboard's Cases page (same filters, CSV download) for the rest.
 */
const discord_js_1 = require("discord.js");
const listPager_1 = require("../../utils/listPager");
const mongo_1 = require("../../database/mongo");
const duration_1 = require("../../utils/duration");
exports.CASE_SEARCH_ACTIONS = ["warn", "timeout", "kick", "ban", "softban", "unban", "untimeout", "temprole", "clearwarnings", "purge", "lock", "unlock"];
/** Matches shown, newest first, ten to a page; the dashboard has the rest. */
exports.CASE_SEARCH_LIMIT = 50;
exports.CASE_SEARCH_PER_PAGE = 10;
const REASON_MAX = 100;
function addCaseSearchSubcommand(sub) {
    return sub
        .setName("search")
        .setDescription("Search cases and warnings by member, moderator, action, reason or date")
        .addUserOption(o => o.setName("user").setDescription("Only this member's records"))
        .addUserOption(o => o.setName("moderator").setDescription("Only records by this moderator"))
        .addStringOption(o => o.setName("action").setDescription("Only this action")
        .addChoices(...exports.CASE_SEARCH_ACTIONS.map(a => ({ name: a, value: a }))))
        .addStringOption(o => o.setName("reason").setDescription("Reason contains this text").setMaxLength(REASON_MAX))
        .addStringOption(o => o.setName("since").setDescription("From this long ago (7d, 2 weeks) or this UTC day (2026-10-01)").setMaxLength(32))
        .addStringOption(o => o.setName("until").setDescription("Up to this long ago (1d) or the end of this UTC day (2026-10-31)").setMaxLength(32));
}
/**
 * A point in time from "7d"/"2 weeks" (that long before `now`) or a UTC day
 * written YYYY-MM-DD (its start, or its end when `endOfDay`). Null when it
 * is neither.
 */
function parseWhen(raw, now, endOfDay = false) {
    const text = (raw ?? "").trim();
    if (!text)
        return null;
    if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
        const d = new Date(`${text}T00:00:00Z`);
        if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== text)
            return null;
        return endOfDay ? new Date(d.getTime() + 86_400_000) : d;
    }
    const seconds = (0, duration_1.parseFriendlyDuration)(text);
    return seconds ? new Date(now - seconds * 1000) : null;
}
/** The Mongo match shared by both collections. Reason text is escaped, never a raw regex. */
function caseSearchMatch(guildId, q) {
    const match = { guildId };
    if (q.userId)
        match.userId = q.userId;
    if (q.moderatorId)
        match.moderatorId = q.moderatorId;
    if (q.reason)
        match.reason = { $regex: q.reason.slice(0, REASON_MAX).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" };
    if (q.since || q.until)
        match.createdAt = { ...(q.since ? { $gte: q.since } : {}), ...(q.until ? { $lt: q.until } : {}) };
    return match;
}
function caseSearchLine(r) {
    const ts = Math.floor(new Date(r.createdAt).getTime() / 1000);
    const reason = (r.reason || "No reason").replace(/\s+/g, " ");
    return `\`${r.action.toUpperCase()}\` <@${r.userId}> by <@${r.moderatorId}> <t:${ts}:R>${r.revoked ? " (revoked)" : ""}\n${reason.slice(0, 80)}${reason.length > 80 ? "…" : ""} · \`${String(r._id)}\``;
}
async function runCaseSearch(interaction) {
    const guildId = interaction.guildId;
    const now = Date.now();
    const sinceRaw = interaction.options.getString("since");
    const untilRaw = interaction.options.getString("until");
    const since = parseWhen(sinceRaw, now);
    const until = parseWhen(untilRaw, now, true);
    if ((sinceRaw && !since) || (untilRaw && !until)) {
        await interaction.reply({ content: "❌ Use a length of time such as `7d` or `2 weeks`, or a UTC day such as `2026-10-01`.", flags: discord_js_1.MessageFlags.Ephemeral });
        return;
    }
    if (since && since.getTime() > now) {
        await interaction.reply({ content: "❌ `since` is in the future, so nothing could match. Use a past day or a length of time like `7d`.", flags: discord_js_1.MessageFlags.Ephemeral });
        return;
    }
    if (since && until && since >= until) {
        await interaction.reply({ content: "❌ `since` has to be before `until`.", flags: discord_js_1.MessageFlags.Ephemeral });
        return;
    }
    const q = {
        userId: interaction.options.getUser("user")?.id ?? null,
        moderatorId: interaction.options.getUser("moderator")?.id ?? null,
        action: interaction.options.getString("action"),
        reason: interaction.options.getString("reason")?.trim() || null,
        since, until,
    };
    await interaction.deferReply({ flags: discord_js_1.MessageFlags.Ephemeral });
    const match = caseSearchMatch(guildId, q);
    const wantCases = q.action !== "warn";
    const wantWarnings = q.action === null || q.action === "warn";
    const fields = "_id userId moderatorId action reason revoked createdAt";
    const [cases, caseTotal, warnings, warningTotal] = await Promise.all([
        wantCases ? mongo_1.ModerationCaseModel.find({ ...match, ...(q.action ? { action: q.action } : {}) }).select(fields).sort({ createdAt: -1 }).limit(exports.CASE_SEARCH_LIMIT).lean() : [],
        wantCases ? mongo_1.ModerationCaseModel.countDocuments({ ...match, ...(q.action ? { action: q.action } : {}) }) : 0,
        wantWarnings ? mongo_1.WarningModel.find(match).select("_id userId moderatorId reason revoked createdAt").sort({ createdAt: -1 }).limit(exports.CASE_SEARCH_LIMIT).lean() : [],
        wantWarnings ? mongo_1.WarningModel.countDocuments(match) : 0,
    ]);
    const rows = [
        ...cases,
        ...warnings.map(w => ({ ...w, action: "warn" })),
    ].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()).slice(0, exports.CASE_SEARCH_LIMIT);
    const total = caseTotal + warningTotal;
    await (0, listPager_1.replyPagedList)(interaction, {
        title: `🔎 ${total.toLocaleString("en-US")} matching record${total === 1 ? "" : "s"}`,
        lines: rows.map(r => `${caseSearchLine(r)}\n`),
        empty: "Nothing matches. Try fewer filters, or a wider date range.",
        perPage: exports.CASE_SEARCH_PER_PAGE,
        note: total > rows.length
            ? `Newest ${rows.length} shown. The dashboard's Cases page has the rest, with the same filters and a CSV download.`
            : "Open one with /case view",
        ephemeral: true,
    });
}
