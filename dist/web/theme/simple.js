"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.cssSimple = void 0;
/**
 * The simpler public site: a calmer home page, a changelog made of short
 * release cards, and a header with four links and two buttons. Loaded last so
 * it wins over the older page styles; colours come from the theme tokens, so
 * every theme keeps working. Signed-in dashboard pages are not touched.
 */
exports.cssSimple = `
/* Header: the dashboard button sits next to Add to Discord on wide screens. */
.nav-actions .nav-dash { margin-left: .5rem; }
@media (min-width: 1041px) {
  .nav-link { padding: 0 .75rem; font-size: .95rem; }
}
.nav-mobile-cta + .nav-mobile-cta { margin-top: .5rem; }

/* Home */
.home-hero h1 { font-size: clamp(2rem, 4.2vw, 3rem); line-height: 1.12; letter-spacing: -.01em; max-width: 18ch; }
.home-hero .lead { font-size: 1.12rem; max-width: 54ch; }
.home-hero .btn-row .btn { min-height: 48px; padding-left: 1.25rem; padding-right: 1.25rem; font-size: 1rem; }
.home-sub { margin: .9rem 0 0; font-size: .95rem; color: var(--muted); }
.home-new {
  margin: 1.25rem 0 0; padding: .7rem .9rem; max-width: 60ch;
  border: 1px solid var(--border); border-radius: var(--r-lg); background: var(--surface);
  font-size: .92rem; color: var(--text-2);
}
.home-new-tag {
  display: inline-block; margin-right: .35rem; padding: .05rem .5rem; border-radius: 999px;
  background: var(--accent-soft); color: var(--text); font-weight: 600; font-size: .8rem;
}
.home-features { grid-template-columns: repeat(auto-fill, minmax(min(17rem, 100%), 1fr)); gap: 1rem; }
.home-feature { gap: .5rem; }
.home-feature h3 { font-size: 1.02rem; }
.home-feature h3 a { color: var(--text); text-decoration: none; }
.home-feature h3 a:hover { color: var(--accent); text-decoration: underline; }
.home-feature p strong { font-weight: 500; color: var(--text-2); }
.home-feature-start { display: flex; flex-wrap: wrap; gap: .4rem; align-items: center; font-size: .88rem; }
.home-feature-start a { margin-left: auto; }
.home-setup { max-width: 52rem; }
.home-tip { margin: 1.25rem 0 0; padding: .8rem 1rem; border-left: 3px solid var(--accent); background: var(--surface); border-radius: 0 var(--r) var(--r) 0; }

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

/* Footer: three short columns. */
footer.site .footer-brand p { max-width: 32ch; }

@media (max-width: 640px) {
  .release { padding: 1rem .9rem .8rem; }
  .release-date { margin-left: 0; width: 100%; }
  .home-hero .lead { font-size: 1.02rem; }
  .home-feature-start a { margin-left: 0; }
}
`;
