"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.starboardTopPanel = starboardTopPanel;
/** "Top posts" on the Starboard settings page: the ten most-starred posts of all time. Read-only. */
const pages_1 = require("../../pages");
const starboardTop_1 = require("../../../services/starboardTop");
const layout_1 = require("./layout");
const moduleKit_1 = require("./moduleKit");
const communityKit_1 = require("./communityKit");
function link(href, label) {
    return `<a class="text-link" href="${(0, pages_1.escapeHtml)(href)}" rel="noopener noreferrer" target="_blank">${(0, pages_1.escapeHtml)(label)}</a>`;
}
function starboardTopPanel(ctx, view, channels) {
    const g = ctx.guild.id;
    const chan = (id) => channels.find(c => c.id === id)?.name;
    const rows = view.entries.map((e, i) => {
        const excerpt = (0, starboardTop_1.storedExcerpt)(e.excerpt, starboardTop_1.STARBOARD_EXCERPT_SHOW_MAX);
        const post = (0, starboardTop_1.starboardPostUrl)(g, e, view.starboardChannelId);
        const name = chan(e.sourceChannelId);
        return `<tr${(0, moduleKit_1.rowAttrs)(null, { rank: i + 1, stars: e.starCount, starred: (0, communityKit_1.epoch)(e.createdAt) })}>
      <td data-label="Rank"><span class="rank-badge${i === 0 ? " rank-1" : ""}">${i + 1}</span></td>
      <td data-label="Stars"><strong>${e.starCount.toLocaleString("en-US")}</strong> ${(0, pages_1.escapeHtml)(view.emoji)}</td>
      <td data-label="Author">${(0, layout_1.personId)(ctx, e.authorId)}</td>
      <td data-label="Post">${excerpt ? (0, pages_1.escapeHtml)(excerpt) : `<span class="faint">No text saved</span>`}
        <span class="faint">${name ? `#${(0, pages_1.escapeHtml)(name)}` : "hidden or deleted channel"} · starred ${(0, layout_1.relTime)(e.createdAt)}</span></td>
      <td data-label="Links">${link((0, starboardTop_1.messageUrl)(g, e.sourceChannelId, e.sourceMessageId), "Original")}${post ? ` · ${link(post, "Starboard post")}` : ""}</td>
    </tr>`;
    }).join("");
    const stars = view.entries.reduce((n, e) => n + e.starCount, 0);
    const authors = new Map();
    for (const e of view.entries)
        authors.set(e.authorId, (authors.get(e.authorId) ?? 0) + 1);
    const topAuthor = [...authors.entries()].sort((a, b) => b[1] - a[1])[0];
    const stats = view.entries.length ? (0, moduleKit_1.summaryStrip)([
        { label: "Top post", value: `${view.entries[0].starCount.toLocaleString("en-US")} ${view.emoji}` },
        { label: "Stars in top list", value: stars },
        { label: "Authors", value: authors.size, hint: topAuthor && topAuthor[1] > 1 ? `One member has ${topAuthor[1]} of these` : undefined },
    ], "Top posts summary") : "";
    const tools = view.entries.length > 3 ? (0, moduleKit_1.listTools)("sb-top", {
        search: "Search posts, authors or channels",
        sorts: [{ value: "rank:asc", label: "Most stars" }, { value: "starred:desc", label: "Newest" }, { value: "starred:asc", label: "Oldest" }],
    }) : "";
    return `<section class="panel-card" aria-labelledby="sb-top-h">
    <h2 id="sb-top-h">Top posts</h2>
    <p class="muted">The ${view.entries.length > 1 ? `${view.entries.length} ` : ""}most-starred posts of all time. Same list as <code class="inline">/starboard top</code>, which can also show the past week or month, or one member's posts.</p>
    ${stats}${tools}
    ${view.entries.length ? `<div class="table-wrap"><table class="case-table" id="sb-top" data-filterable>
      <caption class="visually-hidden">Most-starred posts</caption>
      <thead><tr><th scope="col">#</th><th scope="col">Stars</th><th scope="col">Author</th><th scope="col">Post</th><th scope="col">Links</th></tr></thead>
      <tbody>${rows}</tbody></table></div>${tools ? (0, moduleKit_1.listFoot)("sb-top", "No top posts match that search.") : ""}` : (0, layout_1.emptyState)("No starred posts yet.", "Posts show up here once they reach the starboard. Check that a starboard channel is set above and members react with the star emoji.")}
  </section>`;
}
