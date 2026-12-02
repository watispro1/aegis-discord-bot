"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.SKIP_LABELS = exports.MASS_BAN_MAX = void 0;
exports.parseUserIds = parseUserIds;
exports.planMassBan = planMassBan;
exports.summarizeSkips = summarizeSkips;
exports.idList = idList;
/**
 * /massban planning: which pasted IDs get banned and which are skipped, and
 * why. Pure, so the safety rules are unit-tested without Discord.
 *
 * Safety rules:
 * - at most MASS_BAN_MAX IDs per run (the rest are reported, never banned);
 * - never the moderator, Aegis itself or the server owner;
 * - a member in the server is banned only when both the moderator and Aegis
 *   outrank them (the same hierarchy rule as /ban);
 * - users who are not in the server can be banned by ID (raid accounts that
 *   already left), unless they are banned already.
 */
const hierarchy_1 = require("../permissions/hierarchy");
exports.MASS_BAN_MAX = 50;
/** Discord user IDs are snowflakes of 17 to 20 digits. */
const ID_PATTERN = /\d{17,20}/g;
/** Unique IDs from pasted text (mentions, commas, spaces or new lines all work). */
function parseUserIds(raw, max = exports.MASS_BAN_MAX) {
    const found = String(raw ?? "").match(ID_PATTERN) ?? [];
    const unique = [...new Set(found)];
    return { ids: unique.slice(0, max), overCap: Math.max(0, unique.length - max), duplicates: found.length - unique.length };
}
exports.SKIP_LABELS = {
    self: "you",
    bot: "Aegis itself",
    owner: "the server owner",
    you_cannot: "role equal to or above yours",
    i_cannot: "role equal to or above mine",
    already_banned: "already banned",
};
function planMassBan(ids, ctx) {
    const plan = { ban: [], skipped: [] };
    for (const id of ids) {
        const skip = (reason) => plan.skipped.push({ id, reason });
        if (id === ctx.actorId) {
            skip("self");
            continue;
        }
        if (id === ctx.botId) {
            skip("bot");
            continue;
        }
        if (id === ctx.ownerId) {
            skip("owner");
            continue;
        }
        const top = ctx.memberTops.get(id);
        if (top === undefined) {
            if (ctx.alreadyBanned.has(id))
                skip("already_banned");
            else
                plan.ban.push(id);
            continue;
        }
        if (!(0, hierarchy_1.outranks)({ ownerId: ctx.ownerId, actorId: ctx.actorId, targetId: id, actorTopPosition: ctx.actorTop, targetTopPosition: top })) {
            skip("you_cannot");
            continue;
        }
        if (!(0, hierarchy_1.outranks)({ ownerId: ctx.ownerId, actorId: ctx.botId, targetId: id, actorTopPosition: ctx.botTop, targetTopPosition: top })) {
            skip("i_cannot");
            continue;
        }
        plan.ban.push(id);
    }
    return plan;
}
/** "3 skipped: 2 role equal to or above mine, 1 already banned" grouped by reason. */
function summarizeSkips(skipped) {
    if (!skipped.length)
        return "";
    const counts = new Map();
    for (const s of skipped)
        counts.set(s.reason, (counts.get(s.reason) ?? 0) + 1);
    const parts = [...counts].map(([reason, n]) => `${n} ${exports.SKIP_LABELS[reason]}`);
    return `${skipped.length} skipped: ${parts.join(", ")}`;
}
/** A compact, mention-free list of IDs for an embed, cut to fit `max` characters. */
function idList(ids, max = 1000) {
    const out = [];
    let used = 0;
    for (let i = 0; i < ids.length; i++) {
        const piece = `\`${ids[i]}\``;
        const rest = ids.length - i;
        if (used + piece.length + 1 > max - 20) {
            out.push(`… and ${rest} more`);
            break;
        }
        out.push(piece);
        used += piece.length + 1;
    }
    return out.join(" ") || "None";
}
