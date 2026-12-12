/**
 * 4.5.0 site additions: the site-wide status banner, the sticky section menu
 * on /docs (phones and tablets), the GitHub links on the 404 page, the
 * /support guide and the /changelog/archive list. Site pages only; the
 * dashboard does not use these classes.
 */
export const cssSiteAdditions = String.raw`/* ── Status banner (statusBanner.ts) ─────────────────────────────── */
.status-banner { border-bottom: 1px solid var(--border); background: var(--surface); color: var(--text); font-size: .92rem; }
.status-banner-inner { display: flex; align-items: center; gap: .6rem; min-height: 44px; padding-top: .4rem; padding-bottom: .4rem; }
.status-banner p { margin: 0; }
.status-banner a { font-weight: 600; }
.status-banner-dot { flex: none; width: .6rem; height: .6rem; border-radius: 50%; background: var(--warn); }
.status-banner.warn { border-left: 4px solid var(--warn); }
.status-banner.danger { border-left: 4px solid var(--danger); }
.status-banner.danger .status-banner-dot { background: var(--danger); }
.status-banner.info { border-left: 4px solid var(--accent); }
.status-banner.info .status-banner-dot { background: var(--accent); }

/* ── Docs: the section menu stays in reach while you scroll ───────── */
@media (max-width: 960px) {
  .toc-mobile.toc-sticky { position: sticky; top: calc(var(--nav-h) + env(safe-area-inset-top)); z-index: 6; background: var(--surface); }
  .toc-mobile.toc-sticky[open] nav { max-height: 60vh; overflow-y: auto; overscroll-behavior: contain; }
  .docs-prose .doc-h { scroll-margin-top: calc(var(--nav-h) + 4rem); }
}
.doc-edit { font-weight: 600; }

/* ── 404: GitHub links ─────────────────────────────────────────────── */
.nf-source { display: flex; flex-wrap: wrap; gap: .5rem; list-style: none; padding: 0; margin: 0 0 1.25rem; }
.nf-source li { margin: 0; }

/* ── /support ──────────────────────────────────────────────────────── */
.support-guide { min-width: 0; }
.support-sec { margin: 0 0 2rem; }
.support-sec h2 { scroll-margin-top: calc(var(--nav-h) + 1rem); }

/* ── /changelog/archive ────────────────────────────────────────────── */
.archive-search { margin-top: 0; }
.archive-count { color: var(--text-2); }
.archive-table td[data-label="In short"] { min-width: 14rem; }
@media (max-width: 640px) {
  .archive-table thead { display: none; }
  .archive-table tr { display: block; padding: .6rem 0; border-bottom: 1px solid var(--border); }
  .archive-table th, .archive-table td { display: block; border: 0; padding: .15rem 0; }
  .archive-table td[data-label="In short"] { min-width: 0; }
}
`;
