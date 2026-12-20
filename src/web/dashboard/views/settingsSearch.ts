/**
 * Settings search page (/:guildId/settings/search). A plain GET form, so it
 * works without JavaScript; dashboard-plus.js adds live results from the
 * .json route as you type (data-settings-search*). No inline styles or scripts.
 */
import { escapeHtml as esc, type SiteConfig } from "../../pages";
import { SETTINGS_SEARCH_MAX, type SettingHit } from "../settingsSearch";
import { type GuildContext, emptyState } from "./layout";
import { modulePage } from "./parts";

/** The result list, shared by the page and (as JSON) the live results. */
export function settingsHitList(hits: readonly SettingHit[]): string {
  return `<ul class="search-hits settings-hits">${hits.map((h) => `<li><a href="${esc(h.href)}">${esc(h.title)}</a> <span class="faint">${esc(h.detail)}</span></li>`).join("")}</ul>`;
}

export function renderSettingsSearch(
  cfg: SiteConfig,
  ctx: GuildContext,
  o: { q: string; hits: SettingHit[] },
): string {
  const base = `/dashboard/${esc(ctx.guild.id)}`;
  const results = !o.q
    ? `<p class="faint">Try “log channel”, “blocked words”, “auto role” or “vote bonus”.</p>`
    : o.hits.length
      ? `<p class="faint">${o.hits.length === 1 ? "1 setting matches" : `${o.hits.length} settings match`} “${esc(o.q)}”.</p>${settingsHitList(o.hits)}`
      : emptyState(
          "No setting matches.",
          "Try a shorter word, or browse every page from All settings.",
          { label: "All settings", href: `${base}/settings` },
        );
  return modulePage(cfg, ctx, {
    active: "settings",
    title: "Search settings",
    lead: "Find any setting by what it does, then jump straight to it.",
    path: `${base}/settings/search`,
    body: `<form class="search-row settings-search" method="get" action="${base}/settings/search" role="search" data-settings-search data-settings-search-url="${base}/settings/search.json">
    <label class="visually-hidden" for="settings-q">Search settings</label>
    <input type="search" id="settings-q" name="q" value="${esc(o.q)}" maxlength="${SETTINGS_SEARCH_MAX}" placeholder="Search settings…" autocomplete="off" data-settings-search-input>
    <button class="btn" type="submit">Search</button>
  </form>
  <div class="settings-search-results" data-settings-search-results aria-live="polite">${results}</div>`,
  });
}
