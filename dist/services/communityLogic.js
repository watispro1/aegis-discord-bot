"use strict";
/**
 * Pure helpers for the community commands (giveaways, polls, suggestions,
 * starboard, welcome). Kept free of Discord and Mongo imports so they can be
 * unit-tested directly.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.WELCOME_VARIABLES = exports.REVIEW_TARGET = exports.EMBED_DESCRIPTION_LIMIT = exports.MAX_POLL_OPTIONS = exports.MAX_BOOSTER_MULTIPLIER = exports.MIN_BOOSTER_MULTIPLIER = void 0;
exports.entryWeight = entryWeight;
exports.bonusExtra = bonusExtra;
exports.totalTickets = totalTickets;
exports.pickWeightedWinners = pickWeightedWinners;
exports.applyPollVote = applyPollVote;
exports.pollVoteGuard = pollVoteGuard;
exports.renderPollResultsText = renderPollResultsText;
exports.tallyPoll = tallyPoll;
exports.pollLeaders = pollLeaders;
exports.buildResultBar = buildResultBar;
exports.reviewTransition = reviewTransition;
exports.isSuggestionOpen = isSuggestionOpen;
exports.starEmojiMatches = starEmojiMatches;
exports.effectiveStarCount = effectiveStarCount;
exports.isImageAttachment = isImageAttachment;
exports.pickStarboardMedia = pickStarboardMedia;
exports.renderWelcomeTemplate = renderWelcomeTemplate;
const node_crypto_1 = require("node:crypto");
const templateText_1 = require("./templateText");
exports.MIN_BOOSTER_MULTIPLIER = 1;
exports.MAX_BOOSTER_MULTIPLIER = 10;
/** Number of tickets an entrant gets: boosters get `multiplier`, everyone else one. */
function entryWeight(userId, boosterIds, multiplier) {
    const m = Math.min(exports.MAX_BOOSTER_MULTIPLIER, Math.max(exports.MIN_BOOSTER_MULTIPLIER, Math.floor(multiplier || 1)));
    return boosterIds.has(userId) ? m : 1;
}
/**
 * Extra tickets from the bonus role: `entries - 1`, clamped like the booster
 * multiplier. They stack with the booster bonus (a boosting bonus-role holder
 * with 3× and 2× gets 1 + 2 + 1 = 4 tickets).
 */
function bonusExtra(userId, bonusIds, entries) {
    if (!bonusIds.has(userId))
        return 0;
    return Math.min(exports.MAX_BOOSTER_MULTIPLIER, Math.max(exports.MIN_BOOSTER_MULTIPLIER, Math.floor(entries || 1))) - 1;
}
/** Tickets one entrant holds: 1, plus the booster and bonus-role extras. */
function totalTickets(userId, o) {
    return entryWeight(userId, new Set(o.boosterIds ?? []), o.multiplier ?? 1) + bonusExtra(userId, new Set(o.bonusIds ?? []), o.bonusEntries ?? 1);
}
/**
 * Draw up to `count` distinct winners. Each entrant's chance on every draw is
 * proportional to their weight (booster bonus); a winner is removed before the
 * next draw so nobody wins twice. `exclude` drops previous winners on reroll.
 */
function pickWeightedWinners(entrants, count, options = {}) {
    const rand = options.rand ?? node_crypto_1.randomInt;
    const boosters = new Set(options.boosterIds ?? []);
    const bonus = new Set(options.bonusIds ?? []);
    const excluded = new Set(options.exclude ?? []);
    const multiplier = options.multiplier ?? 1;
    const bonusEntries = options.bonusEntries ?? 1;
    const pool = [...new Set(entrants)]
        .filter(id => !excluded.has(id))
        .map(id => ({ id, weight: entryWeight(id, boosters, multiplier) + bonusExtra(id, bonus, bonusEntries) }));
    const winners = [];
    const target = Math.max(0, Math.floor(count));
    while (winners.length < target && pool.length > 0) {
        const total = pool.reduce((sum, e) => sum + e.weight, 0);
        let ticket = rand(total);
        let idx = 0;
        for (; idx < pool.length; idx++) {
            if (ticket < pool[idx].weight)
                break;
            ticket -= pool[idx].weight;
        }
        const [won] = pool.splice(Math.min(idx, pool.length - 1), 1);
        winners.push(won.id);
    }
    return winners;
}
// Polls
exports.MAX_POLL_OPTIONS = 10;
/**
 * Apply one button press to a user's current choices. Pressing a picked option
 * removes it; single-choice polls replace any previous pick.
 */
function applyPollVote(current, optionIndex, multiselect) {
    if (current.includes(optionIndex)) {
        return { choices: current.filter(i => i !== optionIndex), added: false };
    }
    if (!multiselect)
        return { choices: [optionIndex], added: true };
    return { choices: [...current, optionIndex].sort((a, b) => a - b), added: true };
}
/**
 * Filter that matches a poll only while a user's stored picks are exactly
 * `current`, for compare-and-set vote updates. Missing, null and empty all mean
 * "no picks" (an empty array is never stored, but older documents may hold one).
 */
function pollVoteGuard(userId, current) {
    const key = `votes.${userId}`;
    return current.length === 0 ? { [key]: { $in: [null, []] } } : { [key]: [...current] };
}
/** Discord's limit on an embed description. */
exports.EMBED_DESCRIPTION_LIMIT = 4096;
/**
 * The closed-poll results text. Every option and its count is always shown;
 * if voter lists would push it past Discord's limit, fewer voters are listed
 * per option (with "+N more") until it fits, rather than cutting options off.
 */
function renderPollResultsText(poll, counts, totalVotes, verdict, emojis, limit = exports.EMBED_DESCRIPTION_LIMIT) {
    const voterIds = poll.options.map((_, i) => poll.anonymous ? [] : Object.entries(poll.votes).filter(([, picks]) => picks.includes(i)).map(([uid]) => uid));
    const build = (maxShown) => {
        const lines = poll.options.map((opt, i) => {
            let line = `${emojis[i]} **${opt}** — ${counts[i]} vote${counts[i] !== 1 ? "s" : ""}\n\`${buildResultBar(counts[i], totalVotes)}\``;
            const who = voterIds[i];
            if (who.length > 0) {
                const shown = who.slice(0, maxShown).map((uid) => `<@${uid}>`);
                const rest = who.length - shown.length;
                const tail = rest > 0 ? `${shown.length ? " " : ""}+${rest} ${shown.length ? "more" : `voter${rest !== 1 ? "s" : ""}`}` : "";
                line += `\n${shown.join(" ")}${tail}`;
            }
            return line;
        });
        return `${verdict}\n\n${lines.join("\n\n")}`;
    };
    for (const maxShown of [15, 10, 5, 3, 1, 0]) {
        const text = build(maxShown);
        if (text.length <= limit)
            return text;
    }
    // Options alone cannot exceed the limit with today's caps (10 options of 80
    // characters), but never send Discord an invalid embed.
    return build(0).slice(0, limit);
}
function tallyPoll(votes, optionCount) {
    const counts = new Array(optionCount).fill(0);
    let voters = 0;
    for (const choices of Object.values(votes)) {
        const valid = [...new Set(choices)].filter(i => Number.isInteger(i) && i >= 0 && i < optionCount);
        if (valid.length === 0)
            continue;
        voters++;
        for (const i of valid)
            counts[i]++;
    }
    return { counts, totalVotes: counts.reduce((a, b) => a + b, 0), voters };
}
/** Indices of the leading option(s); empty when nobody voted. Ties return all leaders. */
function pollLeaders(counts) {
    const max = Math.max(0, ...counts);
    if (max === 0)
        return [];
    return counts.flatMap((c, i) => (c === max ? [i] : []));
}
/** Ten-cell text bar, e.g. `██████░░░░ 60%`. Percent is of `total`. */
function buildResultBar(votes, total, width = 10) {
    if (total <= 0)
        return `${"░".repeat(width)} 0%`;
    const pct = Math.round((votes / total) * 100);
    const filled = Math.min(width, Math.max(0, Math.round((pct / 100) * width)));
    return "█".repeat(filled) + "░".repeat(width - filled) + ` ${pct}%`;
}
exports.REVIEW_TARGET = {
    approve: "approved",
    deny: "rejected",
    consider: "considered",
};
/**
 * Whether a review action may move a suggestion from `current`. Approved,
 * rejected and archived are final; "consider" on an already-considered
 * suggestion is a no-op.
 */
function reviewTransition(current, action) {
    if (current === "approved" || current === "rejected" || current === "archived")
        return { ok: false, reason: "final" };
    const next = exports.REVIEW_TARGET[action];
    if (current === next)
        return { ok: false, reason: "unchanged" };
    return { ok: true, next };
}
/** Voting stays open only while a suggestion is pending or under consideration. */
function isSuggestionOpen(status) {
    return status === "pending" || status === "considered";
}
// Starboard
/**
 * Stars that count toward the threshold. When self-starring is off, the
 * author's own reaction is not counted.
 */
/** Whether a reaction's emoji is the configured starboard emoji (unicode name or `<:custom:id>` form). */
function starEmojiMatches(configured, emojiName, emojiString) {
    return (emojiName ?? emojiString) === configured || emojiString === configured;
}
function effectiveStarCount(rawCount, authorReacted, selfStarAllowed) {
    const n = Math.max(0, rawCount);
    return !selfStarAllowed && authorReacted ? Math.max(0, n - 1) : n;
}
const IMAGE_EXT = /\.(png|jpe?g|gif|webp|avif)$/i;
function isImageAttachment(a) {
    if (a.contentType)
        return a.contentType.toLowerCase().startsWith("image/");
    const path = (a.name ?? a.url).split("?")[0];
    return IMAGE_EXT.test(path);
}
/**
 * Decide what a starboard post shows for a message's attachments and embeds:
 * the first non-spoiler image attachment wins, then an embed image or
 * thumbnail; everything else is listed as a link.
 */
function pickStarboardMedia(content, attachments, embeds) {
    let imageUrl = null;
    const extraFiles = [];
    for (const a of attachments) {
        if (!imageUrl && !a.spoiler && isImageAttachment(a)) {
            imageUrl = a.url;
            continue;
        }
        extraFiles.push({ name: a.spoiler ? `SPOILER: ${a.name ?? "file"}` : (a.name ?? "file"), url: a.url });
    }
    if (!imageUrl) {
        for (const e of embeds) {
            const url = e.imageUrl ?? e.thumbnailUrl ?? null;
            if (url) {
                imageUrl = url;
                break;
            }
        }
    }
    let fallbackText = null;
    if (!content?.trim()) {
        const e = embeds.find(x => x.title || x.description);
        if (e) {
            const title = e.title ? (e.url ? `**[${e.title}](${e.url})**` : `**${e.title}**`) : "";
            fallbackText = [title, e.description ?? ""].filter(Boolean).join("\n").slice(0, 4000) || null;
        }
    }
    return { imageUrl, extraFiles, fallbackText };
}
// Welcome
exports.WELCOME_VARIABLES = ["{user}", "{username}", "{server}", "{count}", "{member_count}", "{memberCount}", "{memberOrdinal}"];
/** Fill the welcome variables (see TEMPLATE_VARIABLES in embedSpec.ts); same engine as the real join message. */
function renderWelcomeTemplate(template, ctx) {
    return (0, templateText_1.renderTemplate)(template, {
        user: `<@${ctx.userId}>`,
        username: ctx.username,
        server: ctx.serverName,
        memberCount: ctx.memberCount == null ? "?" : ctx.memberCount,
    });
}
