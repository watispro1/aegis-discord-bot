"use strict";
/**
 * Small helpers that keep bot output inside Discord's limits and stop user
 * text from breaking formatting. Pure; unit-tested.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.DISCORD_LIMITS = void 0;
exports.truncate = truncate;
exports.auditReason = auditReason;
exports.codeBlockSafe = codeBlockSafe;
exports.codeBlock = codeBlock;
exports.fitLines = fitLines;
/** Discord limits used across commands. */
exports.DISCORD_LIMITS = {
    content: 2000,
    embedTitle: 256,
    embedDescription: 4096,
    embedFieldName: 256,
    embedFieldValue: 1024,
    embedFooter: 2048,
    /** X-Audit-Log-Reason: 1–512 characters after URL encoding. */
    auditReason: 512,
};
/** Cut `text` to at most `max` characters, ending with an ellipsis when it was cut. */
function truncate(text, max) {
    const s = String(text ?? "");
    if (s.length <= max)
        return s;
    if (max <= 1)
        return s.slice(0, Math.max(0, max));
    return `${s.slice(0, max - 1)}…`;
}
/**
 * An audit-log reason Discord will accept: at most 512 characters once
 * URL-encoded (non-ASCII characters count several times), never empty.
 */
function auditReason(reason) {
    let s = String(reason ?? "").replace(/[\r\n]+/g, " ").trim() || "No reason provided";
    if (encodeURIComponent(s).length <= exports.DISCORD_LIMITS.auditReason)
        return s;
    // Trim code points until the encoded form fits, leaving room for the ellipsis (3 encoded bytes → 9 chars).
    const chars = Array.from(s);
    while (chars.length > 0 && encodeURIComponent(chars.join("") + "…").length > exports.DISCORD_LIMITS.auditReason) {
        chars.pop();
    }
    s = chars.join("") + "…";
    return s;
}
/** Text safe to put inside a ``` code block: a run of three backticks would end it early. */
function codeBlockSafe(text) {
    return String(text ?? "").replace(/`{3,}/g, (m) => m.split("").join("\u200b"));
}
/** A fenced code block holding `text`, cut so the whole block fits in `max` characters. */
function codeBlock(text, max = exports.DISCORD_LIMITS.embedFieldValue) {
    const body = truncate(codeBlockSafe(text), Math.max(1, max - 8));
    return `\`\`\`\n${body}\n\`\`\``;
}
/** Joins list lines under Discord's 4096-character embed description limit. */
function fitLines(lines, total, max = 4096) {
    const out = [];
    let used = 0;
    for (const line of lines) {
        if (used + line.length + 1 > max - 40)
            break;
        out.push(line);
        used += line.length + 1;
    }
    const hidden = total - out.length;
    return hidden > 0 ? `${out.join("\n")}\n…and ${hidden} more.` : out.join("\n");
}
