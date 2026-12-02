"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.embedValues = embedValues;
exports.variableReference = variableReference;
exports.embedTotal = embedTotal;
exports.embedBuilder = embedBuilder;
/**
 * The embed/message builder: form fields for one embed plus a live preview
 * styled like Discord. Shared by welcome, goodbye and announcements. The
 * preview is rendered on the server too (so it is right without JavaScript);
 * /assets/dashboard.js keeps it current as you type, using data attributes
 * only, never inline script or style.
 */
const pages_1 = require("../../pages");
const embedSpec_1 = require("../../../services/embedSpec");
/** Form values for a stored embed under prefix `p`. */
function embedValues(spec, p) {
    const v = {
        [`${p}title`]: spec?.title ?? "",
        [`${p}description`]: spec?.description ?? "",
        [`${p}color`]: spec?.color !== null && spec?.color !== undefined ? `#${spec.color.toString(16).padStart(6, "0")}` : "",
        [`${p}author`]: spec?.authorName ?? "",
        [`${p}footer`]: spec?.footerText ?? "",
        [`${p}image`]: spec?.imageUrl ?? "",
        [`${p}thumbnail`]: spec?.thumbnailUrl ?? "",
    };
    for (let i = 0; i < embedSpec_1.EMBED_BUILDER_FIELDS; i++) {
        const f = spec?.fields[i];
        v[`${p}fname_${i}`] = f?.name ?? "";
        v[`${p}fvalue_${i}`] = f?.value ?? "";
        v[`${p}finline_${i}`] = f?.inline ?? false;
    }
    return v;
}
/** The variables table, shown next to every template box. */
function variableReference() {
    return `<details class="var-ref"><summary>Variables you can use</summary>
    <table class="var-table"><thead><tr><th scope="col">Variable</th><th scope="col">Becomes</th></tr></thead><tbody>
    ${embedSpec_1.TEMPLATE_VARIABLES.map(([k, d]) => `<tr><td><code class="inline">${(0, pages_1.escapeHtml)(k)}</code></td><td>${(0, pages_1.escapeHtml)(d)}</td></tr>`).join("")}
    </tbody></table></details>`;
}
function previewText(text, sample) {
    return (0, pages_1.escapeHtml)((0, embedSpec_1.renderTemplate)(text, sample));
}
/** Server-side first render of the preview card (the script re-renders it on input). */
function previewCard(f, p, sample, contentKey) {
    const s = (k) => f.str(`${p}${k}`);
    const color = /^#?[0-9a-f]{6}$/i.test(s("color")) ? s("color").replace(/^#?/, "") : "";
    const fields = Array.from({ length: embedSpec_1.EMBED_BUILDER_FIELDS }, (_, i) => i)
        .filter(i => s(`fname_${i}`) && s(`fvalue_${i}`))
        .map(i => `<div class="ep-field${f.on(`${p}finline_${i}`) ? " inline" : ""}"><div class="ep-fname">${previewText(s(`fname_${i}`), sample)}</div><div class="ep-fvalue">${previewText(s(`fvalue_${i}`), sample)}</div></div>`)
        .join("");
    const img = (key, cls) => (s(key) ? `<div class="${cls}" data-ep="${key}">Image: ${(0, pages_1.escapeHtml)(hostOf(s(key)))}</div>` : `<div class="${cls}" data-ep="${key}" hidden></div>`);
    return `<div class="ep-message">
    <div class="ep-avatar" aria-hidden="true">A</div>
    <div class="ep-body">
      <div class="ep-name">Aegis <span class="ep-bot">APP</span></div>
      <div class="ep-content" data-ep="content"${contentKey ? ` data-ep-source="${(0, pages_1.escapeHtml)(contentKey)}"` : ""}>${contentKey ? previewText(f.str(contentKey), sample) : ""}</div>
      <div class="ep-embed" data-ep="embed" data-color="${(0, pages_1.escapeHtml)(color)}">
        <div class="ep-main">
          <div class="ep-author" data-ep="author">${previewText(s("author"), sample)}</div>
          <div class="ep-title" data-ep="title">${previewText(s("title"), sample)}</div>
          <div class="ep-desc" data-ep="description">${previewText(s("description"), sample)}</div>
          <div class="ep-fields" data-ep="fields">${fields}</div>
          ${img("image", "ep-image")}
          <div class="ep-footer" data-ep="footer">${previewText(s("footer"), sample)}</div>
        </div>
        ${img("thumbnail", "ep-thumb")}
      </div>
    </div>
  </div>`;
}
/** Characters Discord counts towards the embed's 6,000 total: title, description, author, footer and fields. */
function embedTotal(f, p) {
    let n = ["title", "description", "author", "footer"].reduce((a, k) => a + f.str(`${p}${k}`).length, 0);
    for (let i = 0; i < embedSpec_1.EMBED_BUILDER_FIELDS; i++)
        n += f.str(`${p}fname_${i}`).length + f.str(`${p}fvalue_${i}`).length;
    return n;
}
function hostOf(url) {
    try {
        return new URL(url).hostname;
    }
    catch {
        return "invalid link";
    }
}
/**
 * The builder. `p` prefixes every field (e_, we_, ge_). `contentKey` names the
 * plain-text box that is sent with the embed, so the preview shows both.
 */
function embedBuilder(f, p, o) {
    const rows = Array.from({ length: embedSpec_1.EMBED_BUILDER_FIELDS }, (_, i) => `
    <div class="embed-field-row" data-embed-field-row${i > 1 && !f.str(`${p}fname_${i}`) && !f.str(`${p}fvalue_${i}`) ? " data-optional" : ""}>
      ${f.text(`${p}fname_${i}`, `Field ${i + 1} name`, embedSpec_1.EMBED_LIMITS.fieldName, undefined, ` data-count-max="${embedSpec_1.EMBED_LIMITS.fieldName}"`)}
      ${f.textarea(`${p}fvalue_${i}`, `Field ${i + 1} value`, embedSpec_1.EMBED_LIMITS.fieldValue, undefined, ' rows="2"')}
      ${f.checkbox(`${p}finline_${i}`, "Inline")}
    </div>`).join("");
    return `<div class="embed-builder" data-embed-builder="${(0, pages_1.escapeHtml)(p)}"
      data-sample-user="${(0, pages_1.escapeHtml)(o.sample.user)}" data-sample-username="${(0, pages_1.escapeHtml)(o.sample.username)}"
      data-sample-server="${(0, pages_1.escapeHtml)(o.sample.server)}" data-sample-count="${(0, pages_1.escapeHtml)(String(o.sample.memberCount))}">
    <fieldset class="embed-inputs"><legend>${(0, pages_1.escapeHtml)(o.legend)}</legend>
      ${o.help ? `<p class="field-help">${o.help}</p>` : ""}
      <div class="field-row two">
        ${f.text(`${p}author`, "Author", embedSpec_1.EMBED_LIMITS.author, undefined, ` data-count-max="${embedSpec_1.EMBED_LIMITS.author}"`)}
        ${f.text(`${p}color`, "Colour (hex)", 7, "Such as #5865F2. Blank uses Discord's default.", ' spellcheck="false" autocapitalize="off" placeholder="#5865F2"')}
      </div>
      ${f.text(`${p}title`, "Title", embedSpec_1.EMBED_LIMITS.title, undefined, ` data-count-max="${embedSpec_1.EMBED_LIMITS.title}"`)}
      ${f.textarea(`${p}description`, "Description", embedSpec_1.EMBED_LIMITS.description, `Up to ${embedSpec_1.EMBED_LIMITS.description.toLocaleString("en-US")} characters. Markdown works.`, ` rows="5" data-count-max="${embedSpec_1.EMBED_LIMITS.description}"`)}
      <div class="field-row two">
        ${f.text(`${p}image`, "Image URL", embedSpec_1.EMBED_LIMITS.url, "https:// links only.", ' inputmode="url" spellcheck="false" autocapitalize="off"')}
        ${f.text(`${p}thumbnail`, "Thumbnail URL", embedSpec_1.EMBED_LIMITS.url, "https:// links only.", ' inputmode="url" spellcheck="false" autocapitalize="off"')}
      </div>
      ${f.text(`${p}footer`, "Footer", embedSpec_1.EMBED_LIMITS.footer, `Small text under the embed. Up to ${embedSpec_1.EMBED_LIMITS.footer.toLocaleString("en-US")} characters.`, ` data-count-max="${embedSpec_1.EMBED_LIMITS.footer}"`)}
      <details class="embed-fields"${rows && Array.from({ length: embedSpec_1.EMBED_BUILDER_FIELDS }, (_, i) => f.str(`${p}fname_${i}`)).some(Boolean) ? " open" : ""}>
        <summary>Fields (up to ${embedSpec_1.EMBED_BUILDER_FIELDS})</summary>
        <p class="field-help">A field shows only when it has both a name and a value. Tick Inline to place up to three side by side.</p>
        ${rows}
      </details>
      ${variableReference()}
      <p class="field-help embed-total" data-embed-total-wrap="${embedSpec_1.EMBED_LIMITS.total}">Total across the embed: <span data-embed-total>${embedTotal(f, p)}</span> of ${embedSpec_1.EMBED_LIMITS.total.toLocaleString("en-US")} characters.</p>
      <p class="callout warn embed-over" data-embed-over${embedTotal(f, p) > embedSpec_1.EMBED_LIMITS.total ? "" : " hidden"}>Discord refuses embeds over ${embedSpec_1.EMBED_LIMITS.total.toLocaleString("en-US")} characters in total. Shorten the description or fields before saving.</p>
    </fieldset>
    <div class="embed-preview-wrap">
      <p class="field-help embed-preview-label" id="${(0, pages_1.escapeHtml)(p)}preview-label"><strong>Live preview</strong> <span class="faint">Variables show sample values: ${(0, pages_1.escapeHtml)(o.sample.user)} in ${(0, pages_1.escapeHtml)(o.sample.server)}.</span></p>
      <div class="embed-preview" data-embed-preview aria-live="polite" aria-labelledby="${(0, pages_1.escapeHtml)(p)}preview-label">${previewCard(f, p, o.sample, o.contentKey)}</div>
      <p class="field-help">Images are not loaded in the preview; their link is shown instead.</p>
    </div>
  </div>`;
}
