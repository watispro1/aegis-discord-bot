"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.entryFilter = entryFilter;
exports.entryUpdate = entryUpdate;
exports.enterGiveaway = enterGiveaway;
exports.needsMemberLookup = needsMemberLookup;
exports.entryConfirmation = entryConfirmation;
exports.giveawayEntryBlock = giveawayEntryBlock;
exports.requirementLines = requirementLines;
exports.bonusLines = bonusLines;
exports.activeGiveawayListContent = activeGiveawayListContent;
exports.giveawayPickerFilter = giveawayPickerFilter;
exports.giveawayRoleProblem = giveawayRoleProblem;
/**
 * Giveaway entry, done in one atomic update so a double-click (or two
 * gateway deliveries) cannot both report "you are entered".
 */
const safeText_1 = require("../utils/safeText");
/**
 * The filter only matches while the user is NOT yet an entrant, so of two
 * concurrent clicks exactly one update matches; the other sees no document
 * and is told it is already entered.
 */
function entryFilter(guildId, messageId, userId) {
    return { guildId, messageId, ended: false, entrants: { $ne: userId } };
}
function entryUpdate(userId, isBooster, hasBonusRole = false) {
    const add = { entrants: userId };
    if (isBooster)
        add.boosterEntrants = userId;
    if (hasBonusRole)
        add.bonusEntrants = userId;
    return { $addToSet: add };
}
async function enterGiveaway(store, ids, isBooster, hasBonusRole = false) {
    const updated = await store.enter(entryFilter(ids.guildId, ids.messageId, ids.userId), entryUpdate(ids.userId, isBooster, hasBonusRole));
    if (updated)
        return { outcome: "entered", entrantCount: updated.entrants?.length ?? null };
    const open = await store.exists({ guildId: ids.guildId, messageId: ids.messageId, ended: false });
    return { outcome: open ? "already" : "closed", entrantCount: null };
}
const DAY_MS = 86_400_000;
/** True when the giveaway needs the member object (role, server age, booster or bonus-role tickets). */
function needsMemberLookup(req, boosterMultiplier) {
    return Boolean(req.requiredRoleId) || (req.minMemberDays ?? 0) > 0 || boosterMultiplier > 1
        || (Boolean(req.bonusRoleId) && (req.bonusEntries ?? 1) > 1);
}
/** The reply after a successful entry, naming any extra tickets. */
function entryConfirmation(tickets, reasons) {
    if (tickets <= 1)
        return "✅ You are entered! Good luck!";
    return `✅ You are entered with **${tickets}** entries (${reasons.join(" + ")})! Good luck!`;
}
/** Why this member can't enter, or null when they can. Days left are rounded up. */
function giveawayEntryBlock(req, facts, now = Date.now()) {
    if (req.requiredRoleId && !facts.hasRequiredRole)
        return `❌ You need the <@&${req.requiredRoleId}> role to enter this giveaway.`;
    const minAccount = req.minAccountAgeDays ?? 0;
    if (minAccount > 0) {
        const ageMs = now - facts.accountCreatedAt.getTime();
        if (ageMs < minAccount * DAY_MS) {
            const left = Math.max(1, Math.ceil((minAccount * DAY_MS - ageMs) / DAY_MS));
            return `❌ Your Discord account must be at least **${minAccount} day${minAccount === 1 ? "" : "s"}** old to enter (${left} more day${left === 1 ? "" : "s"}).`;
        }
    }
    const minMember = req.minMemberDays ?? 0;
    if (minMember > 0) {
        if (!facts.joinedAt)
            return "❌ I couldn't check how long you've been in this server. Try again in a moment.";
        const inServerMs = now - facts.joinedAt.getTime();
        if (inServerMs < minMember * DAY_MS) {
            const left = Math.max(1, Math.ceil((minMember * DAY_MS - inServerMs) / DAY_MS));
            return `❌ You must have been in this server for at least **${minMember} day${minMember === 1 ? "" : "s"}** to enter (${left} more day${left === 1 ? "" : "s"}).`;
        }
    }
    return null;
}
/** Requirement lines for the giveaway embed (empty when there are none). */
function requirementLines(req) {
    const lines = [];
    if (req.requiredRoleId)
        lines.push(`> ⚠️ **Required Role:** <@&${req.requiredRoleId}>`);
    if ((req.minAccountAgeDays ?? 0) > 0)
        lines.push(`> 🗓️ **Account age:** at least ${req.minAccountAgeDays} day${req.minAccountAgeDays === 1 ? "" : "s"}`);
    if ((req.minMemberDays ?? 0) > 0)
        lines.push(`> 🏠 **In this server:** at least ${req.minMemberDays} day${req.minMemberDays === 1 ? "" : "s"}`);
    return lines;
}
/** Bonus ticket lines for the giveaway embed (booster and bonus role). */
function bonusLines(o) {
    const lines = [];
    if ((o.boosterMultiplier ?? 1) > 1)
        lines.push(`> 💎 **Server boosters:** ${o.boosterMultiplier}× entries`);
    if (o.bonusRoleId && (o.bonusEntries ?? 1) > 1)
        lines.push(`> 🎟️ **<@&${o.bonusRoleId}>:** ${o.bonusEntries}× entries`);
    return lines;
}
/** The `/giveaway list` message: as many lines as fit in Discord's 2000 characters, then a count of the rest. */
function activeGiveawayListContent(lines) {
    const header = `🎉 **Active Giveaways (${lines.length}):**\n\n`;
    return `${header}${(0, safeText_1.fitLines)([...lines], lines.length, safeText_1.DISCORD_LIMITS.content - header.length)}`;
}
/** Which giveaways the `message_id` picker offers: running ones, or for reroll the ended ones that were not cancelled. */
function giveawayPickerFilter(guildId, subcommand) {
    return subcommand === "reroll"
        ? { guildId, ended: true, cancelled: { $ne: true } }
        : { guildId, ended: false };
}
/**
 * Why the required or bonus role can't be used, or null. @everyone as the
 * required role says nothing, and as the bonus role gives everyone the same
 * odds; the same role for both gives every entrant the bonus.
 */
function giveawayRoleProblem(guildId, requiredRoleId, bonusRoleId) {
    if (requiredRoleId === guildId)
        return "Everyone has @everyone, so it can't be the required role. Leave `required_role` empty to let anyone enter.";
    if (bonusRoleId === guildId)
        return "Everyone has @everyone, so it can't be a bonus role. Pick a role only some members have.";
    if (requiredRoleId && requiredRoleId === bonusRoleId)
        return "The bonus role is the same as the required role, so every entrant would get the bonus. Pick a different `bonus_role`.";
    return null;
}
