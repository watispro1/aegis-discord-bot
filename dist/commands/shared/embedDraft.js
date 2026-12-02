"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.EMBED_PLACEHOLDER = void 0;
exports.draftFromInput = draftFromInput;
exports.draftPostProblem = draftPostProblem;
exports.buildDraftEmbed = buildDraftEmbed;
exports.draftModal = draftModal;
exports.applyDraftModal = applyDraftModal;
/**
 * The /embed builder's draft: what the user has typed so far, the embed it
 * makes, the modals that edit it, and the checks that run before anything is
 * posted. Kept out of the command file so each stays small; the checks are pure.
 */
const discord_js_1 = require("discord.js");
const inputChecks_1 = require("./inputChecks");
exports.EMBED_PLACEHOLDER = "*Click **Edit Description** to write or edit the embed body...*";
/** Raw option values → a draft, or the first problem with them. Pure. */
function draftFromInput(raw) {
    const color = (0, inputChecks_1.parseHexColor)(raw.color);
    if (!color.ok)
        return color;
    const url = (0, inputChecks_1.checkLink)(raw.url, "title link");
    if (!url.ok)
        return url;
    const image = (0, inputChecks_1.checkLink)(raw.image, "image link");
    if (!image.ok)
        return image;
    const thumbnail = (0, inputChecks_1.checkLink)(raw.thumbnail, "thumbnail link");
    if (!thumbnail.ok)
        return thumbnail;
    const title = raw.title.trim();
    if (!title)
        return { ok: false, error: "The title can't be empty." };
    const draft = {
        title,
        description: raw.description?.trim() ? (0, inputChecks_1.expandNewlines)(raw.description) : exports.EMBED_PLACEHOLDER,
        color: color.value,
        url: url.value,
        footer: raw.footer?.trim() || null,
        image: image.value,
        thumbnail: thumbnail.value,
        author: raw.author?.trim() || null,
    };
    const problem = (0, inputChecks_1.embedTextProblem)(draft);
    return problem ? { ok: false, error: problem } : { ok: true, draft };
}
/** Why a draft can't be posted yet (still the placeholder, or too long), or null. Pure. */
function draftPostProblem(d) {
    if (d.description === exports.EMBED_PLACEHOLDER)
        return "Write the description first with **Edit Description**.";
    return (0, inputChecks_1.embedTextProblem)(d);
}
function buildDraftEmbed(d) {
    const e = new discord_js_1.EmbedBuilder().setTitle(d.title).setDescription(d.description).setColor(d.color).setTimestamp();
    if (d.url)
        e.setURL(d.url);
    if (d.footer)
        e.setFooter({ text: d.footer });
    if (d.image)
        e.setImage(d.image);
    if (d.thumbnail)
        e.setThumbnail(d.thumbnail);
    if (d.author)
        e.setAuthor({ name: d.author });
    return e;
}
const input = (id, label, style, value, max, required = false) => new discord_js_1.ActionRowBuilder().addComponents(new discord_js_1.TextInputBuilder().setCustomId(id).setLabel(label).setStyle(style).setValue(value.slice(0, max)).setMaxLength(max).setRequired(required));
/** The modal behind each edit button, filled with the draft's current values. */
function draftModal(kind, customId, d) {
    const modal = new discord_js_1.ModalBuilder().setCustomId(customId);
    if (kind === "desc") {
        return modal.setTitle("Edit Embed Description").addComponents(input("embed_desc_input", "Description (supports \\n for newlines)", discord_js_1.TextInputStyle.Paragraph, d.description === exports.EMBED_PLACEHOLDER ? "" : d.description, 4000, true));
    }
    if (kind === "meta") {
        return modal.setTitle("Edit Title, Link & Colour").addComponents(input("embed_title_input", "Embed Title", discord_js_1.TextInputStyle.Short, d.title, 256, true), input("embed_url_input", "Title Clickable Link URL (optional)", discord_js_1.TextInputStyle.Short, d.url ?? "", 2000), input("embed_color_input", "Colour (hex like #5865F2, optional)", discord_js_1.TextInputStyle.Short, `#${d.color.toString(16).padStart(6, "0").toUpperCase()}`, 16));
    }
    return modal.setTitle("Edit Images & Author").addComponents(input("embed_author_input", "Author Name (above title)", discord_js_1.TextInputStyle.Short, d.author ?? "", 256), input("embed_image_input", "Large Image URL (bottom)", discord_js_1.TextInputStyle.Short, d.image ?? "", 2000), input("embed_thumb_input", "Small Thumbnail URL (top right)", discord_js_1.TextInputStyle.Short, d.thumbnail ?? "", 2000), input("embed_footer_input", "Footer Text", discord_js_1.TextInputStyle.Short, d.footer ?? "", 2048));
}
/** Apply a submitted modal to the draft: the new draft, or why it was refused (the old one stays). */
function applyDraftModal(kind, submit, d) {
    const get = (id) => {
        try {
            return submit.fields.getTextInputValue(id);
        }
        catch {
            return "";
        }
    };
    if (kind === "desc") {
        const description = (0, inputChecks_1.expandNewlines)(get("embed_desc_input"));
        if (!description.trim())
            return { ok: false, error: "The description can't be empty." };
        const next = { ...d, description };
        const problem = (0, inputChecks_1.embedTextProblem)(next);
        return problem ? { ok: false, error: problem } : { ok: true, draft: next };
    }
    const hex = `#${d.color.toString(16).padStart(6, "0")}`;
    const description = d.description === exports.EMBED_PLACEHOLDER ? null : d.description;
    if (kind === "meta") {
        // A cleared colour box keeps the current colour.
        return fix(draftFromInput({ ...d, description, title: get("embed_title_input"), url: get("embed_url_input"), color: get("embed_color_input").trim() || hex }), d);
    }
    return fix(draftFromInput({
        ...d,
        description,
        color: hex,
        author: get("embed_author_input"), image: get("embed_image_input"), thumbnail: get("embed_thumb_input"), footer: get("embed_footer_input"),
    }), d);
}
/** draftFromInput turns a cleared description back into the placeholder; keep that the same as before. */
function fix(r, before) {
    if (!r.ok)
        return r;
    return { ok: true, draft: { ...r.draft, description: before.description === exports.EMBED_PLACEHOLDER ? exports.EMBED_PLACEHOLDER : r.draft.description } };
}
