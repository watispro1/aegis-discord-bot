"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.inlineReason = inlineReason;
exports.recordLine = recordLine;
exports.fitRecordLines = fitRecordLines;
exports.userInfoEphemeral = userInfoEphemeral;
exports.warningSummary = warningSummary;
/**
 * Pure formatting for /userinfo and the User Info context menu. Kept apart
 * from the command so the rules (who sees what, how records are cut to fit)
 * are unit-tested.
 */
const safeText_1 = require("../utils/safeText");
/** A reason that cannot break inline formatting or run over one line. */
function inlineReason(reason, max = 90) {
    const flat = String(reason ?? "").replace(/[\r\n]+/g, " ").replace(/`/g, "ʹ").trim();
    return (0, safeText_1.truncate)(flat || "No reason given", max);
}
/** One record line: full ID (works with /case view), action, reason, moderator, when. Mentions never ping (allowedMentions is empty). */
function recordLine(entry) {
    const ts = Math.floor(new Date(entry.createdAt).getTime() / 1000);
    const id = `\`${String(entry._id)}\``;
    const action = entry.action.toUpperCase();
    const body = `${id} **${action}** · ${inlineReason(entry.reason)} · <@${entry.moderatorId}> · <t:${ts}:R>`;
    return entry.revoked ? `~~${body}~~ *(undone)*` : body;
}
/** Lines joined under `max` characters with a "+N more" tail when they did not all fit. */
function fitRecordLines(lines, max = 4000, moreHint = "") {
    const out = [];
    let used = 0;
    for (const line of lines) {
        if (used + line.length + 1 > max - 80)
            break;
        out.push(line);
        used += line.length + 1;
    }
    const left = lines.length - out.length;
    if (left > 0)
        out.push(`…and ${left} more${moreHint ? `. ${moreHint}` : ""}`);
    return out.join("\n");
}
/**
 * Whether the reply is private. The right-click menu and moderators' views
 * (which carry warnings, cases and the Trust Score) are always private; anyone
 * else may ask for a private reply.
 */
function userInfoEphemeral(input) {
    if (input.contextMenu || input.viewerIsMod)
        return true;
    return input.requested ?? false;
}
/** "3 active · 1 undone" style summary of warnings. */
function warningSummary(warnings) {
    const undone = warnings.filter(w => w.revoked).length;
    const active = warnings.length - undone;
    return `**${active}** active${undone ? ` · ${undone} undone` : ""}`;
}
