/**
 * The simpler public site: a calmer home page, a changelog made of short
 * release cards, and a header with four links and two buttons. Loaded last so
 * it wins over the older page styles; colours come from the theme tokens, so
 * every theme keeps working. Signed-in dashboard pages are not touched.
 */
export const cssSimple = `
/* Header: the dashboard button sits next to Add to Discord on wide screens. */
.nav-actions .nav-dash { margin-left: .5rem; }
@media (min-width: 1041px) {
  .nav-link { padding: 0 .75rem; font-size: .95rem; }
}
.nav-mobile-cta + .nav-mobile-cta { margin-top: .5rem; }

/* Changelog: one card per release, plain bullets first, details folded away. */
.cl-head h1 { font-size: clamp(1.8rem, 3.6vw, 2.4rem); }
.cl-timeline::before { display: none; }
.release {
  padding: 1.25rem 1.25rem 1rem; margin: 0 0 1rem;
  border: 1px solid var(--border); border-radius: var(--r-lg); background: var(--surface);
}
.release.is-latest { padding-bottom: 1rem; border-color: var(--accent); }
.release-head { justify-content: flex-start; align-items: center; gap: .5rem .75rem; margin-bottom: .6rem; }
.release-title, .release.is-latest .release-title { font: 650 1.2rem/1.3 var(--sans); }
.release-date { color: var(--muted); font-size: .92rem; margin-left: auto; }
.release-short { margin: 0 0 .75rem; padding-left: 1.2rem; max-width: 72ch; }
.release-short li { margin: .3rem 0; line-height: 1.5; }
.release-body { border-radius: var(--r); background: transparent; }
.release.is-latest .release-body { border-color: var(--border); }
.release-body .release-summary { padding: .75rem 1rem 0; margin: 0; font-size: .92rem; }
.release-toggle { font-size: .9rem; }
.cl-toolbar { margin-bottom: 1rem; }


@media (max-width: 640px) {
  .release { padding: 1rem .9rem .8rem; }
  .release-date { margin-left: 0; width: 100%; }
}
`;
