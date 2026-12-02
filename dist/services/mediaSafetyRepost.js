"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.HIDDEN_MEDIA_FIELD = void 0;
exports.guardStarboardMedia = guardStarboardMedia;
exports.hiddenMediaFieldValue = hiddenMediaFieldValue;
exports.guardedRelayLine = guardedRelayLine;
exports.guardTranscriptAttachment = guardTranscriptAttachment;
exports.repostShowsMedia = repostShowsMedia;
exports.stripEmbedMedia = stripEmbedMedia;
const mediaSafety_1 = require("./mediaSafety");
/** Field title for the hidden-media lines on a repost. */
exports.HIDDEN_MEDIA_FIELD = "⚠️ Hidden media";
/**
 * Take flagged media out of a starboard post's inputs. With no mode (guard
 * off or an age-restricted starboard) everything passes through unchanged.
 * A flagged embed keeps its text but loses its image and thumbnail.
 */
function guardStarboardMedia(attachments, embeds, mode) {
    const strip = (x) => {
        const { reasons: _r, ...rest } = x;
        return rest;
    };
    if (!mode)
        return { attachments: attachments.map(strip), embeds: embeds.map(strip), notes: [] };
    const notes = [];
    const keptAttachments = [];
    for (const a of attachments) {
        if (!a.reasons?.length) {
            keptAttachments.push(strip(a));
            continue;
        }
        const name = a.name ?? "file";
        notes.push(mode === "spoiler" ? (0, mediaSafety_1.spoilerMediaLine)(a.reasons, name, a.url) : (0, mediaSafety_1.hiddenMediaLine)(a.reasons, name));
    }
    const keptEmbeds = embeds.map(e => {
        const plain = strip(e);
        if (!e.reasons?.length)
            return plain;
        const url = e.imageUrl ?? e.thumbnailUrl ?? null;
        if (url)
            notes.push(mode === "spoiler" ? (0, mediaSafety_1.spoilerMediaLine)(e.reasons, "embedded image", url) : (0, mediaSafety_1.hiddenMediaLine)(e.reasons));
        return { ...plain, imageUrl: null, thumbnailUrl: null };
    });
    return { attachments: keptAttachments, embeds: keptEmbeds, notes };
}
/** Lines for the hidden-media field, kept under Discord's 1024-character field limit. */
function hiddenMediaFieldValue(notes) {
    const out = [];
    let used = 0;
    for (const n of notes) {
        if (used + n.length + 1 > 1000) {
            out.push(`…and ${notes.length - out.length} more`);
            break;
        }
        out.push(n);
        used += n.length + 1;
    }
    return out.join("\n");
}
/**
 * The relay line for a flagged attachment, or null to relay it as usual.
 * Placeholder mode drops the link; spoiler mode keeps it behind a spoiler.
 */
function guardedRelayLine(a, mode) {
    if (!mode || !a.reasons?.length)
        return null;
    return `📎 ${mode === "spoiler" ? (0, mediaSafety_1.spoilerMediaLine)(a.reasons, a.name, a.url) : (0, mediaSafety_1.hiddenMediaLine)(a.reasons, a.name)}`;
}
/** A ticket transcript attachment with the guard applied: placeholder mode has no link. */
function guardTranscriptAttachment(a, mode) {
    if (!mode || !a.reasons?.length)
        return { name: a.name, url: a.url };
    if (mode === "spoiler")
        return { name: `${a.name} (flagged by Discord as ${(0, mediaSafety_1.reasonsText)(a.reasons)})`, url: a.url };
    return { name: (0, mediaSafety_1.hiddenMediaLine)(a.reasons, a.name), url: "" };
}
/**
 * Whether a repost still shows any of the given media, as an image or as a
 * plain link in a field (not the hidden-media field). Used to skip edits a late flag
 * does not need, so repeated updates of the source do not re-edit the post.
 */
function repostShowsMedia(embeds, urls) {
    const keys = urls.map(mediaSafety_1.mediaUrlKey).filter(Boolean);
    if (!keys.length)
        return false;
    const hit = (u) => !!u && keys.includes((0, mediaSafety_1.mediaUrlKey)(u));
    for (const e of embeds) {
        if (hit(e.image?.url) || hit(e.thumbnail?.url))
            return true;
        // The description is the message text, where a link never renders as media.
        const texts = (e.fields ?? []).filter(f => f.name !== exports.HIDDEN_MEDIA_FIELD).map(f => f.value);
        if (texts.some(t => keys.some(k => t.includes(k))))
            return true;
    }
    return false;
}
/** A posted embed with its image and thumbnail removed and a placeholder field added. */
function stripEmbedMedia(embed, reasons) {
    const { image: _i, thumbnail: _t, ...rest } = embed;
    const fields = [...(embed.fields ?? [])];
    if (!fields.some(f => f.name === exports.HIDDEN_MEDIA_FIELD) && fields.length < 25) {
        fields.push({ name: exports.HIDDEN_MEDIA_FIELD, value: (0, mediaSafety_1.hiddenMediaLine)(reasons) });
    }
    return { ...rest, fields };
}
