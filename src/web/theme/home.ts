/**
 * The home page (4.6.0 redesign) and the closing call to action used at the
 * foot of most public pages (.end-note). Mobile first: one column up to
 * 720px, the hero and its Discord example side by side from 960px. Theme
 * tokens only, so Light, Dark, Steel & Ink and Glass all work; motion is
 * limited to colour changes.
 */
export const cssHome = String.raw`/* ── Home ──────────────────────────────────────────────────────────── */
.home-hero {
  padding: 2rem 0 2.5rem;
  border-bottom: 1px solid var(--border);
  background: linear-gradient(180deg, var(--accent-soft) 0%, var(--bg) 70%);
}
.home-hero-grid { display: grid; grid-template-columns: minmax(0, 1fr); gap: 2rem; align-items: center; }
.home-hero-text { display: flex; flex-direction: column; align-items: flex-start; min-width: 0; }
.home-hero h1 { font-size: clamp(2rem, 1.3rem + 3.4vw, 3.35rem); line-height: 1.08; letter-spacing: -.025em; max-width: 17ch; margin-bottom: .9rem; }
.home-hero .lead { font-size: clamp(1.02rem, .95rem + .35vw, 1.18rem); line-height: 1.6; max-width: 54ch; margin-bottom: 1.5rem; }
.home-hero .btn-row { gap: .6rem; width: 100%; }
.home-hero .btn-row > .btn { min-height: 48px; padding: .55rem 1.3rem; font-size: 1rem; }
.home-hero .btn-row > .btn:not(.ghost) { font-weight: 600; }
.home-sub { display: flex; flex-wrap: wrap; align-items: center; gap: 0 .6rem; margin: 1rem 0 0; font-size: .95rem; color: var(--faint); }
.home-sub a { display: inline-flex; align-items: center; min-height: 44px; font-weight: 500; }
.live-pill {
  display: inline-flex; flex-wrap: wrap; align-items: center; gap: .2rem .5rem; margin-bottom: 1.25rem;
  min-height: 44px; padding: .2rem .9rem; border: 1px solid var(--border); border-radius: 999px;
  background: var(--surface); color: var(--text-2); text-decoration: none; font: 400 .8rem/1.4 var(--mono);
}
.live-pill:hover { border-color: var(--accent); color: var(--text); }
.live-pill-sep { color: var(--border-strong); }
.home-assurances { list-style: none; display: flex; flex-wrap: wrap; gap: .4rem 1.25rem; padding: 0; margin: 1.25rem 0 0; font-size: .9rem; color: var(--text-2); }
.home-assurances li { display: inline-flex; align-items: center; gap: .4rem; margin: 0; }
.home-assurances .f-icon { stroke: var(--ok); }
.home-new {
  margin: 1.25rem 0 0; padding: .7rem .9rem; max-width: 60ch;
  border: 1px solid var(--border); border-radius: var(--r-lg); background: var(--surface);
  font-size: .92rem; color: var(--text-2);
}
.home-new-tag {
  display: inline-block; margin-right: .35rem; padding: .05rem .5rem; border-radius: 999px;
  background: var(--accent-soft); color: var(--text); font-weight: 600; font-size: .8rem;
}
.hero-aside { min-width: 0; }
.hero-caption { margin: .5rem 0 0; font-size: .8rem; color: var(--faint); }

/* Section rhythm: an eyebrow, a heading that says the point, one line under it. */
/* The dashboard's .section-head is a flex row; public pages keep the stacked heading. */
.site-body .section-head { display: grid; grid-template-columns: minmax(0, 1fr); justify-content: start; }
.section-head .eyebrow { margin-bottom: .15rem; color: var(--accent); }
.section-head h2 { font-size: clamp(1.4rem, 1.1rem + 1.2vw, 1.95rem); letter-spacing: -.015em; }
.home-band { background: var(--bg-sunk); }

/* What sets it apart: three cards with a one-line outcome. */
.home-highlights, .home-features, .home-steps { list-style: none; padding: 0; margin: 0; }
.home-highlights { display: grid; grid-template-columns: minmax(0, 1fr); gap: 1rem; }
.home-highlight {
  margin: 0; padding: 1.25rem; border: 1px solid var(--border); border-radius: var(--r-lg);
  background: var(--surface);
}
.home-highlight .f-icon { width: 1.6rem; height: 1.6rem; stroke: var(--accent); margin-bottom: .75rem; }
.home-highlight h3 { margin: 0 0 .2rem; font-size: 1.15rem; }
.home-highlight h3 a { color: var(--text); text-decoration: none; }
.home-highlight h3 a:hover { color: var(--accent); text-decoration: underline; }
.home-highlight p { margin: 0; color: var(--text-2); font-size: .95rem; }
.home-highlight .home-highlight-outcome { margin-bottom: .5rem; color: var(--text); font-weight: 500; }

/* Every feature: compact cards with the command to try. */
.home-features { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(16.5rem, 100%), 1fr)); gap: .85rem; }
.home-feature {
  display: flex; flex-direction: column; gap: .45rem; margin: 0; padding: 1rem 1.1rem;
  border: 1px solid var(--border); border-radius: var(--r-lg); background: var(--surface);
  transition: border-color .15s ease;
}
.home-feature:hover, .home-feature:focus-within { border-color: var(--accent); }
.home-feature-head { display: flex; align-items: center; gap: .6rem; }
.home-feature-head .f-icon { flex-shrink: 0; stroke: var(--accent); }
.home-feature-head h3 { margin: 0; font-size: 1.02rem; }
.home-feature-head h3 a { color: var(--text); text-decoration: none; }
.home-feature-head h3 a:hover { color: var(--accent); text-decoration: underline; }
.home-feature p { margin: 0; color: var(--text-2); font-size: .93rem; flex: 1 1 auto; }
.home-feature-start { display: flex; flex-wrap: wrap; align-items: center; gap: .4rem .6rem; padding-top: .55rem; border-top: 1px solid var(--border); font-size: .85rem; }
.home-feature-start code { font: 400 .82rem var(--mono); color: var(--text); background: var(--code-bg); border: 1px solid var(--border); border-radius: 3px; padding: .1rem .4rem; overflow-wrap: anywhere; }
.home-feature-start a { margin-left: auto; display: inline-flex; align-items: center; min-height: 44px; }

/* Quick start */
.home-setup { max-width: 52rem; }
.home-steps { display: grid; border-top: 1px solid var(--border); }
.home-step { display: grid; grid-template-columns: 2rem minmax(0, 1fr); gap: 1rem; padding: 1rem 0; margin: 0; border-bottom: 1px solid var(--border); }
.home-step-n {
  display: inline-grid; place-items: center; width: 2rem; height: 2rem; border-radius: 50%;
  border: 1px solid var(--accent); color: var(--accent); font: 500 .85rem var(--mono); background: var(--accent-soft);
}
.home-step h3 { font-size: 1rem; margin: .2rem 0; }
.home-step p { margin: 0 0 .5rem; color: var(--text-2); font-size: .95rem; }
.home-step .code-block { margin: .4rem 0 0; }
.home-tip { margin: 1.25rem 0 0; padding: .8rem 1rem; border-left: 3px solid var(--accent); background: var(--surface); border-radius: 0 var(--r) var(--r) 0; }
.home-faq { max-width: 52rem; }

/* Closing call to action, shared by most public pages. */
.end-note {
  display: flex; flex-direction: column; align-items: flex-start; gap: 1rem;
  margin: 2.5rem 0 1rem; padding: 1.5rem;
  border: 1px solid var(--border); border-radius: var(--r-lg); background: var(--surface);
}
.end-note p { margin: 0; color: var(--text-2); max-width: 60ch; }
.end-note p strong { display: block; margin-bottom: .2rem; color: var(--text); font-size: 1.15rem; }
.end-note .btn-row { width: 100%; }

@media (min-width: 720px) {
  .home-hero { padding: 3rem 0 3.5rem; }
  .home-highlights { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .end-note { flex-direction: row; flex-wrap: wrap; justify-content: space-between; align-items: center; padding: 1.75rem 2rem; }
  .end-note .btn-row { width: auto; }
}
@media (min-width: 960px) {
  .home-hero { padding: 4rem 0 4.5rem; }
  .home-hero-grid { grid-template-columns: minmax(0, 1.15fr) minmax(0, .85fr); gap: 3.5rem; }
}
/* ── Mobile hero: less density, one dominant call to action ─────────── */
@media (max-width: 480px) {
  .home-hero { padding: 1.25rem 0 1.75rem; }
  .home-hero h1 { font-size: 1.95rem; line-height: 1.12; max-width: none; margin-bottom: .6rem; }
  .home-hero .eyebrow { font-size: .72rem; margin-bottom: .35rem; }
  .home-hero .lead { font-size: 1rem; line-height: 1.55; margin-bottom: 1.1rem; }
  .home-hero .btn-row { gap: .5rem; }
  .home-hero .btn-row > .btn { flex: 1 1 0; min-height: 48px; padding: .45rem .6rem; font-size: .92rem; }
  .home-hero .btn-row > .btn:not(.ghost) { flex: 1 1 100%; min-height: 52px; font-size: 1.05rem; font-weight: 600; }
  .home-hero .home-assurances { margin-top: .75rem; gap: .3rem 1rem; font-size: .85rem; }
  .home-hero .live-pill { order: 10; margin: 1rem 0 0; font-size: .72rem; border-radius: var(--r-lg); }
  .home-hero .hero-aside { display: none; }
  .home-sub { gap: 0 1rem; }
  .home-sub > span[aria-hidden="true"] { display: none; }
  .home-feature-start a { margin-left: 0; }
  .end-note { padding: 1.25rem 1rem; }
  .end-note .btn-row > .btn { flex: 1 1 100%; }
}
@media (prefers-reduced-motion: reduce) { .home-feature { transition: none; } }
[data-theme="glass"] .home-hero { background: transparent; }
[data-theme="glass"] .home-band { background: rgba(255, 255, 255, .02); }
[data-theme="glass"] :is(.home-highlight, .end-note) { background-color: rgba(255, 255, 255, .03); border-color: rgba(255, 255, 255, .12); }
`;
