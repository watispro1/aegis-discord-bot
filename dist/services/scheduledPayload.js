"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.EMBED_PAYLOAD_PREFIX = void 0;
exports.encodeScheduledPayload = encodeScheduledPayload;
exports.decodeScheduledPayload = decodeScheduledPayload;
exports.scheduledPayloadPreview = scheduledPayloadPreview;
/**
 * Scheduled messages store one string payload. A plain payload is posted as
 * the description of the "Scheduled Message" embed (how /automation message
 * has always worked). A payload made with the dashboard's embed builder is
 * this prefix plus JSON: the message text and a full embed spec, re-validated
 * with normalizeEmbedSpec every time it is read.
 */
const embedSpec_1 = require("./embedSpec");
exports.EMBED_PAYLOAD_PREFIX = "aegis:embed:v1:";
function encodeScheduledPayload(text, embed) {
    if (!embed)
        return text;
    return exports.EMBED_PAYLOAD_PREFIX + JSON.stringify({ text, embed });
}
function decodeScheduledPayload(payload) {
    if (typeof payload !== "string" || !payload.startsWith(exports.EMBED_PAYLOAD_PREFIX))
        return { text: String(payload ?? ""), embed: null };
    try {
        const o = JSON.parse(payload.slice(exports.EMBED_PAYLOAD_PREFIX.length));
        return { text: typeof o.text === "string" ? o.text.slice(0, 2000) : "", embed: (0, embedSpec_1.normalizeEmbedSpec)(o.embed) };
    }
    catch {
        return { text: "", embed: null };
    }
}
/** One line for lists: the text, or the embed's title. */
function scheduledPayloadPreview(payload) {
    const { text, embed } = decodeScheduledPayload(payload);
    if (text)
        return embed ? `${text} (+ embed)` : text;
    if (embed)
        return `Embed: ${embed.title ?? embed.description ?? "untitled"}`;
    return "";
}
