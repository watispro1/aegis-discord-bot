"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.renderTemplate = exports.ordinal = exports.TEMPLATE_VARIABLES = exports.EMBED_BUILDER_FIELDS = exports.EMBED_LIMITS = void 0;
exports.safeEmbedUrl = safeEmbedUrl;
exports.embedLength = embedLength;
exports.embedIsEmpty = embedIsEmpty;
exports.normalizeEmbedSpec = normalizeEmbedSpec;
exports.fillEmbedSpec = fillEmbedSpec;
exports.buildEmbedFromSpec = buildEmbedFromSpec;
/**
 * A stored embed (welcome, goodbye and dashboard announcements), its Discord
 * limits, and how it is turned into a discord.js embed. Pure apart from the
 * EmbedBuilder import, so the dashboard and the bot share one set of rules.
 */
const discord_js_1 = require("discord.js");
/** Discord's documented embed limits (https://docs.discord.com/developers/resources/message#embed-object-embed-limits). */
exports.EMBED_LIMITS = {
    title: 256,
    description: 4096,
    fields: 25,
    fieldName: 256,
    fieldValue: 1024,
    footer: 2048,
    author: 256,
    total: 6000,
    content: 2000,
    url: 2048,
};
/** Most field rows the dashboard builder shows (Discord allows 25). */
exports.EMBED_BUILDER_FIELDS = 10;
var templateText_1 = require("./templateText");
Object.defineProperty(exports, "TEMPLATE_VARIABLES", { enumerable: true, get: function () { return templateText_1.TEMPLATE_VARIABLES; } });
Object.defineProperty(exports, "ordinal", { enumerable: true, get: function () { return templateText_1.ordinal; } });
Object.defineProperty(exports, "renderTemplate", { enumerable: true, get: function () { return templateText_1.renderTemplate; } });
const templateText_2 = require("./templateText");
/** An https URL Discord will accept for an embed image, or null. */
function safeEmbedUrl(value) {
    if (typeof value !== "string")
        return null;
    const s = value.trim();
    if (!s || s.length > exports.EMBED_LIMITS.url || /[\s<>"']/.test(s))
        return null;
    try {
        const u = new URL(s);
        return u.protocol === "https:" && u.hostname.includes(".") ? u.toString() : null;
    }
    catch {
        return null;
    }
}
function text(value, max) {
    if (typeof value !== "string")
        return null;
    const s = value.trim();
    return s ? s.slice(0, max) : null;
}
/** Characters counted toward Discord's 6000-character embed total. */
function embedLength(spec) {
    return (spec.title?.length ?? 0) + (spec.description?.length ?? 0) + (spec.authorName?.length ?? 0) +
        (spec.footerText?.length ?? 0) + spec.fields.reduce((n, f) => n + f.name.length + f.value.length, 0);
}
/** Whether a spec would render as an empty embed (Discord refuses those). */
function embedIsEmpty(spec) {
    return !spec.title && !spec.description && !spec.authorName && !spec.footerText && !spec.imageUrl && !spec.thumbnailUrl && spec.fields.length === 0;
}
/**
 * Reads a stored spec defensively (documents may be old or hand-edited):
 * clamps every length, drops non-https URLs, and returns null for anything
 * that is not an object or would be empty.
 */
function normalizeEmbedSpec(value) {
    if (!value || typeof value !== "object" || Array.isArray(value))
        return null;
    const o = value;
    const color = typeof o.color === "number" && Number.isInteger(o.color) && o.color >= 0 && o.color <= 0xffffff ? o.color : null;
    const fields = Array.isArray(o.fields)
        ? o.fields.slice(0, exports.EMBED_LIMITS.fields).flatMap((f) => {
            if (!f || typeof f !== "object")
                return [];
            const r = f;
            const name = text(r.name, exports.EMBED_LIMITS.fieldName);
            const val = text(r.value, exports.EMBED_LIMITS.fieldValue);
            return name && val ? [{ name, value: val, inline: r.inline === true }] : [];
        })
        : [];
    const spec = {
        title: text(o.title, exports.EMBED_LIMITS.title),
        description: text(o.description, exports.EMBED_LIMITS.description),
        color,
        authorName: text(o.authorName, exports.EMBED_LIMITS.author),
        footerText: text(o.footerText, exports.EMBED_LIMITS.footer),
        imageUrl: safeEmbedUrl(o.imageUrl),
        thumbnailUrl: safeEmbedUrl(o.thumbnailUrl),
        fields,
    };
    if (embedIsEmpty(spec) || embedLength(spec) > exports.EMBED_LIMITS.total)
        return null;
    return spec;
}
/**
 * Fills template variables in every text part, clamps each part, then keeps
 * the aggregate under Discord's 6,000-character embed limit. A stored spec
 * passes that check before expansion, but placeholders such as {server} can
 * grow it past the limit afterwards, and Discord rejects the whole message.
 * Trimming order: trailing fields first, then the description, footer,
 * author and title, so the most important text survives.
 */
function fillEmbedSpec(spec, values) {
    const fill = (s, max) => (s ? (values ? (0, templateText_2.renderTemplate)(s, values) : s).slice(0, max) : null);
    const out = {
        ...spec,
        title: fill(spec.title, exports.EMBED_LIMITS.title),
        description: fill(spec.description, exports.EMBED_LIMITS.description),
        authorName: fill(spec.authorName, exports.EMBED_LIMITS.author),
        footerText: fill(spec.footerText, exports.EMBED_LIMITS.footer),
        fields: spec.fields.map(f => ({
            name: fill(f.name, exports.EMBED_LIMITS.fieldName) ?? "",
            value: fill(f.value, exports.EMBED_LIMITS.fieldValue) ?? "",
            inline: f.inline,
        })).filter(f => f.name && f.value),
    };
    let over = embedLength(out) - exports.EMBED_LIMITS.total;
    while (over > 0 && out.fields.length) {
        const f = out.fields.pop();
        over -= f.name.length + f.value.length;
    }
    for (const key of ["description", "footerText", "authorName", "title"]) {
        if (over <= 0)
            break;
        const text = out[key];
        if (!text)
            continue;
        const keep = Math.max(0, text.length - over);
        over -= text.length - keep;
        out[key] = keep > 1 ? text.slice(0, keep - 1) + "…" : null;
    }
    return out;
}
/** Builds the discord.js embed, filling template variables in every text part. */
function buildEmbedFromSpec(spec, values) {
    const filled = fillEmbedSpec(spec, values);
    const embed = new discord_js_1.EmbedBuilder();
    if (filled.title)
        embed.setTitle(filled.title);
    if (filled.description)
        embed.setDescription(filled.description);
    if (filled.color !== null)
        embed.setColor(filled.color);
    if (filled.authorName)
        embed.setAuthor({ name: filled.authorName });
    if (filled.footerText)
        embed.setFooter({ text: filled.footerText });
    if (filled.imageUrl)
        embed.setImage(filled.imageUrl);
    if (filled.thumbnailUrl)
        embed.setThumbnail(filled.thumbnailUrl);
    if (filled.fields.length)
        embed.addFields(filled.fields);
    return embed;
}
