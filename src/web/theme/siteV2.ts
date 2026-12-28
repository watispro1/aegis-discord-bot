/**
 * Website 1.0.0: the public site's design layer, served on its own as
 * /assets/site-v2.css and linked after /assets/site.css on public pages only
 * (layout.ts leaves it off the signed-in dashboard, which has its own layer).
 *
 * It restyles what the older layers draw rather than replacing them, so every
 * page, route and class keeps working: one type scale, softer radii, layered
 * shadows instead of hard borders, a translucent sticky header, a hero with a
 * soft accent glow, card hover states, a calmer status banner, a sturdier
 * footer and larger touch targets on phones. Colours come from the theme
 * tokens (base.ts, themes.ts), so Light, Dark, Steel & Ink and Glass all
 * follow it and the WCAG checks on those tokens still hold. Motion is limited
 * to short hover transitions and is off under prefers-reduced-motion. No web
 * fonts, no images, no JavaScript.
 */
export const cssSiteV2 = String.raw`
/* Tokens added by the layer */
:root {
  --v2-r: 12px;
  --v2-r-lg: 18px;
  --v2-r-xl: 24px;
  --v2-shadow-sm: 0 1px 2px rgba(17, 24, 20, .05), 0 1px 1px rgba(17, 24, 20, .04);
  --v2-shadow-md: 0 10px 30px -12px rgba(17, 24, 20, .18), 0 2px 6px rgba(17, 24, 20, .05);
  --v2-shadow-lg: 0 30px 70px -28px rgba(17, 24, 20, .35), 0 8px 20px -10px rgba(17, 24, 20, .12);
  --v2-glow: color-mix(in srgb, var(--accent) 18%, transparent);
  --v2-glow-2: color-mix(in srgb, var(--accent) 9%, transparent);
  --v2-line: color-mix(in srgb, var(--border) 75%, transparent);
  --v2-ease: cubic-bezier(.2, .7, .2, 1);
}
:is([data-theme="dark"], [data-theme="steel"], [data-theme="glass"]) {
  --v2-shadow-sm: 0 1px 2px rgba(0, 0, 0, .4);
  --v2-shadow-md: 0 12px 30px -12px rgba(0, 0, 0, .6), 0 2px 6px rgba(0, 0, 0, .3);
  --v2-shadow-lg: 0 30px 70px -24px rgba(0, 0, 0, .75);
  --v2-glow: color-mix(in srgb, var(--accent) 14%, transparent);
  --v2-glow-2: color-mix(in srgb, var(--accent) 7%, transparent);
}

/* Type */
.site-body { font-size: 16.5px; }
.site-body h1 { font-weight: 800; letter-spacing: -.035em; line-height: 1.08; }
.site-body h2 { font-weight: 750; letter-spacing: -.025em; line-height: 1.15; }
.site-body h3 { font-weight: 650; letter-spacing: -.012em; }
.site-body .lead { font-size: clamp(1.05rem, 1rem + .3vw, 1.22rem); line-height: 1.6; color: var(--text-2); }
.site-body .eyebrow {
  display: inline-flex; align-items: center; gap: .4rem;
  padding: .2rem .65rem; border-radius: 999px;
  background: var(--accent-soft); color: var(--text);
  font: 600 .72rem/1.6 var(--mono); letter-spacing: .06em; text-transform: uppercase;
}
.site-body :focus-visible { outline: 2px solid var(--focus); outline-offset: 3px; border-radius: 6px; }

/* Header: translucent and sticky */
.site-body .nav {
  background: color-mix(in srgb, var(--bg) 86%, transparent);
  border-bottom: 1px solid var(--v2-line);
}
@supports ((-webkit-backdrop-filter: blur(1px)) or (backdrop-filter: blur(1px))) {
  html:not([data-theme="glass"]) .site-body .nav { -webkit-backdrop-filter: saturate(1.5) blur(14px); backdrop-filter: saturate(1.5) blur(14px); }
}
@media (prefers-reduced-transparency: reduce) { .site-body .nav { background: var(--bg); } }
.site-body .brand { font-weight: 750; letter-spacing: -.02em; }
.site-body .brand-mark { border-radius: 7px; background: var(--accent); color: var(--accent-ink); box-shadow: var(--v2-shadow-sm); }
@media (min-width: 961px) {
  .site-body .nav-link { border-radius: 999px; padding: 0 .8rem; min-height: 36px; margin: 4px 0; transition: background .15s var(--v2-ease), color .15s var(--v2-ease); }
  .site-body .nav-link:hover { background: var(--hover); }
  .site-body .nav-link[aria-current="page"] { box-shadow: none; border-radius: 999px; background: var(--accent-soft); color: var(--text); font-weight: 600; }
  .site-body .nav-dropdown-menu { border-radius: var(--v2-r-lg); padding: .45rem; border-color: var(--v2-line); box-shadow: var(--v2-shadow-lg); }
  .site-body .nav-dropdown-link { border-radius: 10px; }
}

/* Buttons */
.site-body .btn {
  border-radius: var(--v2-r); font-weight: 650; letter-spacing: -.005em;
  box-shadow: var(--v2-shadow-sm);
  transition: transform .15s var(--v2-ease), box-shadow .15s var(--v2-ease), background-color .15s var(--v2-ease), border-color .15s var(--v2-ease);
}
.site-body .btn:not(.ghost) { box-shadow: 0 1px 0 rgba(255, 255, 255, .18) inset, var(--v2-shadow-md); }
.site-body .btn.ghost { background: var(--surface); border-color: var(--v2-line); }
.site-body .btn.ghost:hover { background: var(--hover); border-color: var(--border-strong); }
.site-body .icon-btn { border-radius: 10px; }
@media (hover: hover) and (prefers-reduced-motion: no-preference) {
  .site-body .btn:hover { transform: translateY(-1px); }
  .site-body .btn:active { transform: none; }
}

/* Status banner: one calm strip under the header */
.site-body .status-banner { border: 0; border-bottom: 1px solid var(--v2-line); border-radius: 0; background: color-mix(in srgb, var(--warn) 9%, var(--bg)); box-shadow: none; }
.site-body .status-banner.danger { background: color-mix(in srgb, var(--danger) 9%, var(--bg)); }
.site-body .status-banner.info { background: color-mix(in srgb, var(--accent) 9%, var(--bg)); }
.site-body .status-banner.warn, .site-body .status-banner.danger, .site-body .status-banner.info { border-left: 0; }
.site-body .status-banner-inner { justify-content: center; min-height: 42px; padding-top: .35rem; padding-bottom: .35rem; text-align: center; }
.site-body .status-banner-dot { box-shadow: 0 0 0 4px color-mix(in srgb, currentColor 0%, transparent); }

/* Page heads: a soft band with the accent glow */
.site-body .page-head { position: relative; }
.site-body main > .page-head:first-child,
.site-body main > .wrap > .page-head:first-child { padding-top: clamp(1.5rem, 1rem + 2vw, 3rem); }
.site-body .page-head h1 { font-size: clamp(2.1rem, 1.5rem + 2.6vw, 3.2rem); }
.site-body .page-head .lead, .site-body .page-head > p { max-width: 44rem; }
.site-body .breadcrumbs { font-size: .85rem; }

/* Sections */
.site-body .section { padding-top: clamp(3rem, 2rem + 4vw, 5.5rem); padding-bottom: clamp(3rem, 2rem + 4vw, 5.5rem); }
.site-body .section-head { max-width: 46rem; margin-left: auto; margin-right: auto; text-align: center; margin-bottom: clamp(1.75rem, 1.2rem + 2vw, 3rem); }
.site-body .section-head .eyebrow { width: fit-content; max-width: 100%; margin-left: auto; margin-right: auto; }
.site-body .section-head h2 { font-size: clamp(1.75rem, 1.25rem + 2vw, 2.6rem); margin-top: .7rem; }
.site-body .section-head p:last-child { color: var(--muted); font-size: 1.05rem; }
.site-body .home-band { background: linear-gradient(180deg, var(--bg-sunk), var(--bg)); border-top: 1px solid var(--v2-line); border-bottom: 1px solid var(--v2-line); }

/* Home hero */
.site-body .home-hero {
  position: relative; isolation: isolate; overflow: hidden;
  background:
    radial-gradient(52rem 30rem at 88% -8rem, var(--v2-glow), transparent 68%),
    radial-gradient(36rem 26rem at -6rem 110%, var(--v2-glow-2), transparent 70%),
    var(--bg);
  border-bottom: 1px solid var(--v2-line);
}
.site-body .home-hero::before {
  content: ""; position: absolute; inset: 0; z-index: -1; pointer-events: none;
  background-image: linear-gradient(var(--v2-line) 1px, transparent 1px), linear-gradient(90deg, var(--v2-line) 1px, transparent 1px);
  background-size: 44px 44px;
  -webkit-mask-image: radial-gradient(60rem 30rem at 70% 0, #000 10%, transparent 70%);
  mask-image: radial-gradient(60rem 30rem at 70% 0, #000 10%, transparent 70%);
  opacity: .55;
}
html[data-theme="glass"] .site-body .home-hero::before { display: none; }
.site-body .home-hero h1 { font-size: clamp(2.3rem, 1.5rem + 2.8vw, 3.6rem); max-width: 17ch; }
.site-body .home-hero .lead { max-width: 36rem; }
.site-body .live-pill { border-radius: 999px; box-shadow: var(--v2-shadow-sm); background: var(--surface); border-color: var(--v2-line); }
.site-body .hero-aside .dc { border-radius: var(--v2-r-lg); box-shadow: var(--v2-shadow-lg); transform: perspective(1400px) rotateY(-4deg) rotateX(2deg); }
@media (prefers-reduced-motion: reduce), (max-width: 960px) { .site-body .hero-aside .dc { transform: none; } }
.site-body .home-assurances li { font-weight: 500; }
.site-body .home-new { border-radius: var(--v2-r); box-shadow: var(--v2-shadow-sm); border-color: var(--v2-line); }
.site-body .home-new-tag { border-radius: 999px; background: var(--accent); color: var(--accent-ink); }

/* Hero numbers (home.ts heroStats) */
.hero-stats {
  display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 0;
  margin: 1.6rem 0 0; padding: 0; max-width: 40rem;
  border: 1px solid var(--v2-line); border-radius: var(--v2-r-lg);
  background: var(--surface); box-shadow: var(--v2-shadow-sm); overflow: hidden;
}
.hero-stats > div { padding: .8rem 1rem; }
.hero-stats > div + div { border-left: 1px solid var(--v2-line); }
.hero-stats dt { margin: 0; color: var(--muted); font-size: .78rem; font-weight: 500; }
.hero-stats dd { margin: 0; color: var(--text); font-size: 1.3rem; font-weight: 750; letter-spacing: -.02em; line-height: 1.3; font-variant-numeric: tabular-nums; }
@media (max-width: 600px) {
  .hero-stats { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .hero-stats > div:nth-child(3) { border-left: 0; }
  .hero-stats > div:nth-child(n+3) { border-top: 1px solid var(--v2-line); }
}

/* Cards: one family across pages */
.site-body :is(.home-feature, .home-highlight, .panel-card, .f-card, .pricing-card, .uptime-card, .latency-card, .st-section, .end-note, .support-sec, .issue-group, .cref-group) {
  border-radius: var(--v2-r-lg);
  border-color: var(--v2-line);
  box-shadow: var(--v2-shadow-sm);
}
.site-body :is(.home-feature, .home-highlight, .f-card) {
  background: var(--surface);
  transition: transform .18s var(--v2-ease), box-shadow .18s var(--v2-ease), border-color .18s var(--v2-ease);
}
@media (hover: hover) and (prefers-reduced-motion: no-preference) {
  .site-body :is(.home-feature, .home-highlight, .f-card):hover { transform: translateY(-2px); box-shadow: var(--v2-shadow-md); border-color: var(--border-strong); }
}
.site-body :is(.home-feature, .home-highlight) .f-icon { border-radius: 10px; }
.site-body .home-step-n { border-radius: 12px; background: var(--accent); color: var(--accent-ink); box-shadow: var(--v2-shadow-md); }
.site-body .end-note {
  background:
    radial-gradient(30rem 14rem at 100% 0, var(--v2-glow), transparent 70%),
    var(--surface);
  padding: clamp(1.5rem, 1rem + 2vw, 2.5rem);
}
.site-body .panel-card.premium-price, .site-body .pricing-card { box-shadow: var(--v2-shadow-md); }

/* Code, accordions, tables */
.site-body .code-block pre, .site-body pre.block { border-radius: var(--v2-r); }
.site-body .accordion .acc { border-radius: var(--v2-r); }
.site-body .acc > summary { min-height: 52px; }
.site-body table { border-radius: var(--v2-r); }

/* Changelog product tabs (pages/changelog.ts) */
.site-body .cl-tabs a, .site-body .cl-tab { border-radius: 999px; }

/* Vote page (pages/vote.ts) */
.vote-page > section { margin-top: clamp(2.25rem, 1.5rem + 2vw, 3.5rem); }
.vote-page > section > h2 { margin-bottom: 1rem; }
.vote-hero .btn-row { margin-top: 1.25rem; }
.vote-page { padding-bottom: clamp(2rem, 1.5rem + 2vw, 4rem); }
.vote-hero { display: grid; gap: clamp(1.5rem, 1rem + 2vw, 3rem); grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr); align-items: center; }
.vote-perks { display: grid; gap: 1rem; grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr)); list-style: none; padding: 0; margin: 0; }
.vote-perks li { margin: 0; padding: 1.1rem 1.2rem; background: var(--surface); border: 1px solid var(--v2-line); border-radius: var(--v2-r-lg); box-shadow: var(--v2-shadow-sm); }
.vote-perks h3 { margin: 0 0 .35rem; font-size: 1.02rem; }
.vote-perks p { margin: 0; color: var(--muted); }
.vote-card { padding: 1.4rem; background: radial-gradient(24rem 12rem at 100% 0, var(--v2-glow), transparent 70%), var(--surface); border: 1px solid var(--v2-line); border-radius: var(--v2-r-xl); box-shadow: var(--v2-shadow-lg); }
.vote-card dl { display: grid; grid-template-columns: auto 1fr; gap: .45rem 1rem; margin: 1rem 0 0; }
.vote-card dt { color: var(--muted); }
.vote-card dd { margin: 0; font-weight: 600; }
.vote-steps { counter-reset: vs; list-style: none; padding: 0; margin: 0; display: grid; gap: .8rem; }
.vote-steps li { counter-increment: vs; position: relative; margin: 0; padding: .2rem 0 .2rem 2.8rem; }
.vote-steps li::before { content: counter(vs); position: absolute; left: 0; top: 0; width: 2rem; height: 2rem; display: grid; place-items: center; border-radius: 10px; background: var(--accent-soft); color: var(--text); font-weight: 700; }
@media (max-width: 860px) { .vote-hero { grid-template-columns: 1fr; } }

/* Footer */
.site-body footer.site { background: linear-gradient(180deg, var(--bg), var(--bg-sunk)); border-top: 1px solid var(--v2-line); }
.site-body footer.site .footer-title { font-size: .74rem; letter-spacing: .08em; text-transform: uppercase; color: var(--muted); }
.site-body footer.site a { text-decoration: none; }
.site-body footer.site a:hover { text-decoration: underline; }

/* Phones and touch */
@media (max-width: 960px) {
  .site-body .nav-links .nav-link, .site-body .nav-dropdown-link { min-height: 48px; font-size: 1rem; }
  .site-body .nav-mobile-cta .btn { min-height: 50px; }
  .site-body .section-head { text-align: left; }
  .site-body .section-head .eyebrow { margin-left: 0; }
}
@media (max-width: 600px) {
  .site-body { font-size: 16px; }
  .site-body .status-banner-inner { justify-content: flex-start; text-align: left; }
  .site-body .home-hero h1 { font-size: clamp(2.1rem, 1.6rem + 3vw, 2.6rem); }
  .site-body :is(.home-feature, .home-highlight, .panel-card, .f-card, .end-note) { border-radius: var(--v2-r); }
  .site-body .btn { min-height: 48px; }
}
@media (prefers-reduced-motion: reduce) {
  .site-body *, .site-body *::before, .site-body *::after { transition-duration: 0s !important; }
}
@media print {
  .site-body .home-hero, .site-body main { background: none; }
  .site-body .home-hero::before { display: none; }
}

/* ---- Command changelog (/changelog/commands) ---- */
.site-body .cc-chips {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin: 14px 0 18px;
}
.site-body .cc-chips-label {
  font-size: 0.85rem;
  color: var(--ink-muted);
  margin-right: 4px;
}
.site-body .cc-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 11px;
  border-radius: 999px;
  border: 1px solid var(--line);
  background: var(--surface);
  color: var(--ink);
  font-size: 0.86rem;
  text-decoration: none;
  transition: border-color 0.15s ease, transform 0.15s ease;
}
.site-body .cc-chip:hover {
  border-color: var(--accent);
  transform: translateY(-1px);
}
.site-body .cc-chip-n {
  font-size: 0.76rem;
  color: var(--ink-muted);
}
.site-body .cc-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(320px, 1fr));
  gap: 18px;
  margin: 18px 0 28px;
}
.site-body .cc-card {
  border-radius: 18px;
  border: 1px solid var(--line);
  background: var(--surface);
  padding: 18px 20px;
  box-shadow: 0 2px 10px color-mix(in srgb, var(--ink) 5%, transparent);
}
.site-body .cc-card-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  padding-bottom: 12px;
  margin-bottom: 12px;
  border-bottom: 1px solid var(--line);
}
.site-body .cc-card-head h2 {
  margin: 0;
  font-size: 1.08rem;
  display: flex;
  align-items: baseline;
  gap: 8px;
}
.site-body .cc-count {
  font-size: 0.82rem;
  font-weight: 500;
  color: var(--ink-muted);
}
.site-body .cc-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.site-body .cc-item-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  font-size: 0.82rem;
  color: var(--ink-muted);
  margin-bottom: 4px;
}
.site-body .cc-ver {
  font-weight: 600;
  color: var(--ink);
  text-decoration: none;
}
.site-body .cc-ver:hover {
  text-decoration: underline;
}
.site-body .cc-badge {
  display: inline-block;
  padding: 1px 8px;
  border-radius: 999px;
  font-size: 0.74rem;
  font-weight: 600;
  border: 1px solid var(--line);
}
.site-body .cc-badge-added { color: var(--ok, #4ade80); border-color: color-mix(in srgb, var(--ok, #4ade80) 40%, transparent); }
.site-body .cc-badge-changed { color: var(--accent); border-color: color-mix(in srgb, var(--accent) 40%, transparent); }
.site-body .cc-badge-fixed { color: var(--warn, #fbbf24); border-color: color-mix(in srgb, var(--warn, #fbbf24) 40%, transparent); }
.site-body .cc-badge-removed { color: var(--bad, #f87171); border-color: color-mix(in srgb, var(--bad, #f87171) 40%, transparent); }
.site-body .cc-badge-security { color: var(--bad, #f87171); border-color: color-mix(in srgb, var(--bad, #f87171) 40%, transparent); }
.site-body .cc-item-text {
  margin: 0;
  font-size: 0.92rem;
  line-height: 1.5;
  color: var(--ink-muted);
}
.site-body .cc-foot {
  margin-top: 24px;
}

@media (prefers-reduced-motion: reduce) {
  .site-body .home-hero::before { display: none; }
  .site-body .cc-chip { transition: none; }
  .site-body .cc-chip:hover { transform: none; }
}
`;
