/**
 * Changelog on phones (/changelog, /dashboard/changelog, /changelog/framework).
 * Loaded last, after simple.ts, so it wins over the older changelog rules.
 * Checked at 360 to 430px wide in Light, Dark, Steel & Ink and Glass: nothing
 * may widen the page, and every control is at least 44px tall to tap.
 * Colours come from the theme tokens only, so every theme keeps working.
 */
export const cssChangelogMobile = String.raw`
/* ── Changelog: long lines, code and tables ─────────────────────────── */
/* Long file names and URLs in code wrap instead of pushing the page sideways. */
.cl-page code.inline {
  white-space: normal; overflow-wrap: anywhere; word-break: normal;
  -webkit-box-decoration-break: clone; box-decoration-break: clone;
}
.cl-head-text, .release, .release-head, .release-title, .changes, .changes li, .release-short li, .release-summary { min-width: 0; }
.release-title, .cl-head h1, .changes li, .release-short li, .release-summary, .cl-feeds a { overflow-wrap: anywhere; }
.cl-page pre { max-width: 100%; white-space: pre-wrap; overflow-wrap: anywhere; }
.cl-page img { max-width: 100%; height: auto; }

/* Tables under a change (changelogBlocks.ts): a normal grid on wide screens. */
.cl-table { margin: .6rem 0 .4rem; max-width: 100%; }
.cl-table table { margin: 0; font-size: .88rem; }
.cl-table th { white-space: nowrap; }
.cl-page .cl-table td code.inline { white-space: normal; }
.release-body .changes li > p { margin: .5rem 0 0; }

@media (max-width: 640px) {
  /* Bot / Dashboard / Framework switch: three equal tabs, version under the name. */
  .cl-product { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); width: 100%; }
  .cl-product-tab {
    min-width: 0; min-height: 48px; padding: .3rem .35rem;
    flex-direction: column; justify-content: center; gap: 0;
    text-align: center; line-height: 1.25; font-size: .9rem;
  }
  .cl-product-v { font-size: .7rem; }

  /* Feed links and the "Copy link" button: full-size tap targets. The dots
     between links are dropped, since a wrapped row would leave one dangling. */
  .cl-feeds { gap: 0 1.25rem; }
  .cl-feeds .sep { display: none; }
  .cl-feeds a { display: inline-flex; align-items: center; min-height: 44px; }
  .release-copy { min-height: 44px; margin-left: 0; padding: 0 .75rem; }
  .release-head { gap: .25rem .75rem; }
  .release-date { width: auto; }

  /* The toolbar stops being sticky on phones, so it needs no backing of its
     own; a solid one showed as a dark block on Glass's gradient. */
  .cl-toolbar { background: none; }

  /* Version list without JavaScript: one column of 44px rows. */
  .toc-mobile nav a { min-height: 44px; align-items: center; }

  /* Tables become one card per row, each cell labelled from its column heading. */
  .cl-table { overflow: visible; border: 0; background: none; }
  .cl-table table, .cl-table tbody, .cl-table tr, .cl-table td { display: block; width: auto; }
  .cl-table thead { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
  .cl-table tr { padding: .55rem .7rem; margin: 0 0 .5rem; border: 1px solid var(--border); border-radius: var(--r); background: var(--bg-sunk); }
  .cl-table td { padding: .15rem 0; border: 0; }
  .cl-table td[data-label]::before {
    content: attr(data-label); display: block;
    font: 500 .68rem/1.5 var(--mono); color: var(--muted); text-transform: uppercase; letter-spacing: .05em;
  }

  /* Change lists: a little less indent so lines keep their length. */
  .changes, .release-short { padding-left: 1rem; }
  .changes li ul { padding-left: .9rem; }
}

/* Very narrow phones (360px and below): tighter cards. */
@media (max-width: 380px) {
  .release { padding: .9rem .75rem .75rem; }
  .change-group { padding: .7rem .65rem .25rem; }
  .release-toggle { padding: .4rem .65rem; }
}
`;
