"use strict";
/**
 * Pure helpers for slash-command autocomplete. Discord accepts at most 25
 * choices, each name and string value at most 100 characters.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.MAX_CHOICE_LENGTH = exports.MAX_AUTOCOMPLETE_CHOICES = void 0;
exports.clipChoice = clipChoice;
exports.rankChoices = rankChoices;
exports.shortAge = shortAge;
exports.MAX_AUTOCOMPLETE_CHOICES = 25;
exports.MAX_CHOICE_LENGTH = 100;
/** Shorten to Discord's 100-character choice limit with an ellipsis. */
function clipChoice(text, max = exports.MAX_CHOICE_LENGTH) {
    const clean = text.replace(/\s+/g, " ").trim();
    return clean.length <= max ? clean : `${clean.slice(0, max - 1).trimEnd()}…`;
}
/**
 * Filter and order choices for what the member has typed so far: matches at
 * the start of the value or name first, then anywhere, keeping the input order
 * (e.g. newest first) within each group.
 */
function rankChoices(items, query, limit = exports.MAX_AUTOCOMPLETE_CHOICES) {
    const q = query.trim().toLowerCase();
    const starts = [];
    const contains = [];
    for (const item of items) {
        if (!item.value || item.value.length > exports.MAX_CHOICE_LENGTH)
            continue;
        if (!q) {
            starts.push(item);
            continue;
        }
        const value = item.value.toLowerCase();
        const name = item.name.toLowerCase();
        if (value.startsWith(q) || name.startsWith(q))
            starts.push(item);
        else if (value.includes(q) || name.includes(q) || (item.keywords ?? "").toLowerCase().includes(q))
            contains.push(item);
    }
    return [...starts, ...contains]
        .slice(0, Math.max(0, Math.min(limit, exports.MAX_AUTOCOMPLETE_CHOICES)))
        .map((item) => ({ name: clipChoice(item.name || item.value), value: item.value }));
}
/** Short relative age for choice labels, e.g. "3d ago". Discord timestamps don't render in choices. */
function shortAge(date, now = Date.now()) {
    const ms = Math.max(0, now - new Date(date).getTime());
    const m = Math.floor(ms / 60_000);
    if (m < 1)
        return "just now";
    if (m < 60)
        return `${m}m ago`;
    const h = Math.floor(m / 60);
    if (h < 48)
        return `${h}h ago`;
    const d = Math.floor(h / 24);
    if (d < 60)
        return `${d}d ago`;
    return `${Math.floor(d / 30)}mo ago`;
}
