"use strict";
/**
 * Ranking and formatting for /starboard top and the dashboard's "Top posts"
 * list. Pure: the Mongo queries live in starboardTopQuery.ts.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.PERIOD_LABELS = exports.STARBOARD_EXCERPT_SHOW_MAX = exports.STARBOARD_EXCERPT_STORE_MAX = exports.STARBOARD_TOP_AUTHORS = exports.STARBOARD_TOP_LIMIT = exports.STARBOARD_TOP_PERIODS = void 0;
exports.isStarboardTopPeriod = isStarboardTopPeriod;
exports.periodStart = periodStart;
exports.inPeriod = inPeriod;
exports.compareTopEntries = compareTopEntries;
exports.rankTopEntries = rankTopEntries;
exports.rankTopAuthors = rankTopAuthors;
exports.compareAuthors = compareAuthors;
exports.storedExcerpt = storedExcerpt;
exports.clipText = clipText;
exports.escapeDiscordText = escapeDiscordText;
exports.messageUrl = messageUrl;
exports.starboardPostUrl = starboardPostUrl;
exports.formatTopLine = formatTopLine;
exports.formatTopAuthors = formatTopAuthors;
exports.formatTopDescription = formatTopDescription;
exports.topTitle = topTitle;
exports.STARBOARD_TOP_PERIODS = ["week", "month", "all"];
exports.STARBOARD_TOP_LIMIT = 10;
exports.STARBOARD_TOP_AUTHORS = 3;
/** Longest excerpt kept on an entry; display clips it further. */
exports.STARBOARD_EXCERPT_STORE_MAX = 200;
exports.STARBOARD_EXCERPT_SHOW_MAX = 90;
const DAY_MS = 86_400_000;
const PERIOD_DAYS = { week: 7, month: 30 };
exports.PERIOD_LABELS = {
    week: "past 7 days",
    month: "past 30 days",
    all: "all time",
};
function isStarboardTopPeriod(value) {
    return typeof value === "string" && exports.STARBOARD_TOP_PERIODS.includes(value);
}
/**
 * The earliest starboard date a period includes, or null for all time.
 * Periods count from when a post reached the starboard.
 */
function periodStart(period, now = new Date()) {
    if (period === "all")
        return null;
    return new Date(now.getTime() - PERIOD_DAYS[period] * DAY_MS);
}
/** Whether an entry falls inside a period (the same rule the Mongo query uses). */
function inPeriod(entry, period, now = new Date()) {
    const start = periodStart(period, now);
    return start === null || new Date(entry.createdAt).getTime() >= start.getTime();
}
/**
 * Most stars first; ties go to the post that reached the starboard first,
 * then to the lower message ID so the order never flips between calls.
 * Matches the Mongo sort { starCount: -1, createdAt: 1 }.
 */
function compareTopEntries(a, b) {
    if (b.starCount !== a.starCount)
        return b.starCount - a.starCount;
    const at = new Date(a.createdAt).getTime();
    const bt = new Date(b.createdAt).getTime();
    if (at !== bt)
        return at - bt;
    return a.sourceMessageId < b.sourceMessageId ? -1 : a.sourceMessageId > b.sourceMessageId ? 1 : 0;
}
/** Filter by period and author, rank, and keep the top `limit`. */
function rankTopEntries(entries, opts = {}) {
    const period = opts.period ?? "all";
    const limit = Math.max(1, Math.min(opts.limit ?? exports.STARBOARD_TOP_LIMIT, 25));
    return entries
        .filter(e => inPeriod(e, period, opts.now) && (!opts.authorId || e.authorId === opts.authorId))
        .sort(compareTopEntries)
        .slice(0, limit);
}
/** Total stars per author, most first (ties: more posts, then lower ID). */
function rankTopAuthors(entries, limit = exports.STARBOARD_TOP_AUTHORS) {
    const totals = new Map();
    for (const e of entries) {
        const t = totals.get(e.authorId) ?? { authorId: e.authorId, stars: 0, posts: 0 };
        t.stars += Math.max(0, e.starCount);
        t.posts += 1;
        totals.set(e.authorId, t);
    }
    return [...totals.values()].sort(compareAuthors).slice(0, limit);
}
function compareAuthors(a, b) {
    if (b.stars !== a.stars)
        return b.stars - a.stars;
    if (b.posts !== a.posts)
        return b.posts - a.posts;
    return a.authorId < b.authorId ? -1 : a.authorId > b.authorId ? 1 : 0;
}
/** Plain one-line text for storing on an entry: whitespace collapsed, clipped. */
function storedExcerpt(text, max = exports.STARBOARD_EXCERPT_STORE_MAX) {
    const flat = (text ?? "").replace(/\s+/g, " ").trim();
    return clipText(flat, max);
}
function clipText(text, max) {
    const chars = [...text];
    return chars.length > max ? `${chars.slice(0, max - 1).join("").trimEnd()}…` : text;
}
/** Escape Discord markdown so an excerpt cannot add links, mentions styling or formatting. */
function escapeDiscordText(text) {
    return text.replace(/([\\`*_~|>[\]#<-])/g, "\\$1").replace(/@/g, "@\u200b");
}
function messageUrl(guildId, channelId, messageId) {
    return `https://discord.com/channels/${guildId}/${channelId}/${messageId}`;
}
/** The starboard post's link: the channel saved on the entry, else the current starboard channel. */
function starboardPostUrl(guildId, entry, currentChannelId) {
    const channelId = entry.starboardChannelId || currentChannelId;
    return channelId ? messageUrl(guildId, channelId, entry.starboardMessageId) : null;
}
/** One ranked line for the /starboard top embed. */
function formatTopLine(entry, rank, o) {
    const links = [`[Original](${messageUrl(o.guildId, entry.sourceChannelId, entry.sourceMessageId)})`];
    const post = starboardPostUrl(o.guildId, entry, o.starboardChannelId);
    if (post)
        links.push(`[Starboard](${post})`);
    const head = `**${rank}.** ${o.emoji} **${entry.starCount}** · <@${entry.authorId}> · <#${entry.sourceChannelId}> · ${links.join(" · ")}`;
    const excerpt = storedExcerpt(entry.excerpt, exports.STARBOARD_EXCERPT_SHOW_MAX);
    return excerpt ? `${head}\n> ${escapeDiscordText(excerpt)}` : `${head}\n> *no text*`;
}
/** "Top authors: @a (42 ⭐), @b (30 ⭐)", or null when there are none. */
function formatTopAuthors(authors, emoji) {
    if (!authors.length)
        return null;
    return `**Top authors:** ${authors.map(a => `<@${a.authorId}> (${a.stars} ${emoji} · ${a.posts} post${a.posts === 1 ? "" : "s"})`).join(", ")}`;
}
/** The embed description: ranked lines plus the authors line, kept under Discord's 4096 limit. */
function formatTopDescription(lines, authorsLine, max = 4096) {
    const footer = authorsLine ? `\n\n${authorsLine}` : "";
    const out = [];
    let used = footer.length;
    for (const line of lines) {
        const add = (out.length ? 2 : 0) + line.length;
        if (used + add > max)
            break;
        out.push(line);
        used += add;
    }
    return `${out.join("\n\n")}${footer}`;
}
/** Title for the embed, e.g. "Top starred posts (past 7 days)". */
function topTitle(period, filtered) {
    return `${filtered ? "Top starred posts by this member" : "Top starred posts"} (${exports.PERIOD_LABELS[period]})`;
}
