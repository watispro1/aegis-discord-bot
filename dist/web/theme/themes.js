"use strict";
/**
 * Optional themes and the theme picker.
 *
 * - Steel & Ink: near-black ink, warm paper text, steel accent and stone
 *   secondary text, serif headings. Editorial, no saturated colour.
 * - Glass (beta): dark frosted glass over slowly drifting colour glows, with three
 *   material levels (resting, raised, overlay). The tokens below are solid;
 *   translucency and blur live in glass.ts / glassDashboard.ts and are only
 *   switched on where backdrop-filter is supported and the visitor has not
 *   asked for reduced transparency, so the fallback is the solid palette.
 *
 * Light (:root) and Dark live in base.ts. tests/siteThemes.test.ts checks the
 * text and status tokens of every theme against WCAG AA.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.cssThemeSurfaces = exports.cssThemeTokens = void 0;
/** Token blocks; included right after cssBase so later files can read them. */
exports.cssThemeTokens = String.raw `
[data-theme="steel"] {
  --bg: #0c0d0f;
  --bg-sunk: #111316;
  --surface: #15171a;
  --text: #f2f0ea;
  --text-2: #d8d6cf;
  --muted: #a9aba7;
  --faint: #979995;
  --border: #2a2d31;
  --border-strong: #3a3e43;
  --accent: #c5cdc8;
  --accent-hover: #e3e8e4;
  --accent-ink: #0c0d0f;
  --accent-soft: #23292a;
  --link: #c5cdc8;
  --ok: #8cc59c;
  --warn: #d6ad6a;
  --danger: #e8938a;
  --code-bg: #1a1d20;
  --mark: #4a4334;
  --on-fill: #0c0d0f;
  --selection: #c5cdc8;
  --selection-ink: #0c0d0f;
  --scroll-thumb: #3a3e43;
  --hover: #1f2225;
  --serif: "Iowan Old Style", Charter, "Bitstream Charter", "Sitka Text", Cambria, Georgia, serif;
  color-scheme: dark;
}

[data-theme="glass"] {
  /* Solid palette: what everyone gets without backdrop-filter or with
     prefers-reduced-transparency. Deep blue-black, light text. */
  --bg: #0b0d12;
  --bg-sunk: #10131a;
  --surface: #151922;
  --text: #f5f7fb;
  --text-2: #dfe4ec;
  --muted: #b8bfcb;
  --faint: #a8b0bd;
  --border: #262b36;
  --border-strong: #3a414f;
  --accent: #a9c8ff;
  --accent-hover: #cadeff;
  --accent-ink: #0b0d12;
  --accent-soft: #1b2539;
  --link: #b0ccff;
  --ok: #80dca8;
  --warn: #f2c46e;
  --danger: #ff9e96;
  --code-bg: #131720;
  --mark: #4d4224;
  --on-fill: #0b0d12;
  --selection: #3b4f78;
  --selection-ink: #f5f7fb;
  --focus: #cadeff;
  --scroll-thumb: #3a414f;
  --hover: #1d2230;
  --r: 12px;
  --r-lg: 20px;
  /* Ambient glow colours behind the glass, at their brightest (already
     flattened over --bg); tests check text against each of them. */
  --glass-a: #1a2a56;
  --glass-b: #36204a;
  --glass-c: #0d3a3e;
  --glass-d: #3a2a16;
  /* Materials, used only where backdrop-filter is available:
     resting (cards, sidebar), raised (top bar, header pill) and overlay
     (menus, dialogs, toasts). Each is dark enough on its own for AA text. */
  --glass-surface: rgba(21, 25, 34, .52);
  --glass-raised: rgba(19, 23, 31, .66);
  --glass-strong: rgba(15, 18, 25, .84);
  --glass-edge: rgba(255, 255, 255, .13);
  --glass-hi: rgba(255, 255, 255, .17);
  --glass-blur: 22px;
  color-scheme: dark;
}

`;
/** Component overrides and the picker; included near the end so they win. */
exports.cssThemeSurfaces = String.raw `
/* ── Brand mark: the shield, tinted with the theme's text colour ─────── */
@supports ((mask-image: none) or (-webkit-mask-image: none)) {
  .brand-mark {
    background: var(--text); color: transparent; font-size: 0; border-radius: 0;
    -webkit-mask: url("/assets/mark.svg") center / contain no-repeat;
    mask: url("/assets/mark.svg") center / contain no-repeat;
  }
}

/* ── Theme picker ─────────────────────────────────────────────────────── */
.theme-picker { position: relative; }
.theme-picker > summary { list-style: none; }
.theme-picker > summary::-webkit-details-marker { display: none; }
html:not(.js) .theme-picker { display: none; }
.theme-menu {
  position: absolute; right: 0; top: calc(100% + 6px); z-index: 60;
  display: grid; gap: 2px; min-width: 13rem; padding: .35rem;
  background: var(--surface); border: 1px solid var(--border-strong); border-radius: var(--r-lg);
  box-shadow: 0 8px 24px rgba(0, 0, 0, .14);
}
/* A light shadow disappears on dark pages; the dark palettes get a deeper one. */
:is([data-theme="dark"], [data-theme="steel"]) .theme-menu { box-shadow: 0 12px 32px rgba(0, 0, 0, .5); }
.theme-menu-title { margin: .2rem .55rem .3rem; font: 500 .72rem/1.4 var(--mono); text-transform: uppercase; letter-spacing: .06em; color: var(--muted); }
.theme-opt {
  display: flex; align-items: center; gap: .6rem; width: 100%; min-height: 44px;
  padding: .35rem .55rem; border: 0; border-radius: var(--r);
  font: 400 .9rem/1.2 var(--sans); color: var(--text-2); background: transparent;
  text-align: left; cursor: pointer;
}
.theme-opt:hover { background: var(--hover); color: var(--text); }
.theme-opt:focus-visible { outline: 2px solid var(--focus); outline-offset: -2px; }
.theme-opt[aria-pressed="true"] { color: var(--text); font-weight: 500; background: var(--accent-soft); }
.theme-opt[aria-pressed="true"]::after {
  content: ""; margin-left: auto; width: 9px; height: 5px;
  border-left: 2px solid var(--accent); border-bottom: 2px solid var(--accent);
  transform: translateY(-2px) rotate(-45deg);
}
/* Each swatch is the theme's page colour with its accent in the corner; a
   neutral ring keeps the light ones visible on light menus and the dark ones
   on dark menus. */
.theme-swatch { flex: none; width: 18px; height: 18px; border-radius: 50%; border: 0; box-shadow: inset 0 0 0 1px rgba(128, 128, 128, .55); forced-color-adjust: none; }
.theme-swatch[data-swatch="system"] { background: linear-gradient(135deg, #fbfaf8 50%, #161716 50%); }
.theme-swatch[data-swatch="light"] { background: linear-gradient(135deg, #fbfaf8 58%, #17695a 58%); }
.theme-swatch[data-swatch="dark"] { background: linear-gradient(135deg, #161716 58%, #5ec2a6 58%); }
.theme-swatch[data-swatch="steel"] { background: linear-gradient(135deg, #0c0d0f 58%, #c5cdc8 58%); }
.theme-swatch[data-swatch="glass"] { background: radial-gradient(circle at 30% 30%, #6d8fe0, transparent 60%), radial-gradient(circle at 75% 70%, #a46cc0, transparent 55%), #0b0d12; }
/* Beta badge: themes still being tuned (BETA_THEMES in layout.ts). */
.theme-beta {
  margin-left: .1rem; padding: 0 .3rem; border: 1px solid var(--border-strong); border-radius: 3px;
  font: 600 .64rem/1.5 var(--mono); letter-spacing: .04em; text-transform: uppercase; color: var(--muted);
}
.user-theme-picker { flex-wrap: wrap; }

/* ── Every theme: error summaries take a danger ring when focused ───── */
.error-summary:focus, .error-summary:focus-visible { outline: 2px solid var(--danger); outline-offset: 2px; }
@media (forced-colors: active) {
  .theme-opt[aria-pressed="true"] { outline: 2px solid Highlight; outline-offset: -2px; }
  :focus-visible { outline-color: Highlight; }
}

/* ── Steel & Ink ──────────────────────────────────────────────────────── */
/* Editorial: serif display type at a book weight, hairline rules instead of
   shadows, mono small caps for labels, numbers set like figures in a report. */
[data-theme="steel"] {
  --k-changed: #a9bcc9;
  --k-fixed: #c9b9a0;
}
[data-theme="steel"] h1, [data-theme="steel"] h2 { font-family: var(--serif); font-weight: 500; letter-spacing: -0.012em; }
[data-theme="steel"] .app-body .dash-head h1 { font-weight: 500; letter-spacing: -.015em; font-size: clamp(1.7rem, 2.6vw, 2.2rem); }
[data-theme="steel"] .app-body .ov-health h2, [data-theme="steel"] .app-body .panel-card > h2:first-child,
[data-theme="steel"] .app-body .card-head h2, [data-theme="steel"] .app-body .quick-head h2, [data-theme="steel"] .error-summary h2 { font-weight: 500; font-size: 1.15rem; letter-spacing: 0; }
[data-theme="steel"] .nav-link[aria-current="page"] { box-shadow: inset 0 -1px 0 var(--accent); }
/* Labels: mono small caps, wide tracking. */
[data-theme="steel"] th, [data-theme="steel"] .app-body .app-content th,
[data-theme="steel"] .app-body .nav-group-title, [data-theme="steel"] .ov-health-kicker, [data-theme="steel"] .app-body .dash-eyebrow { font-family: var(--mono); font-weight: 500; letter-spacing: .1em; }
/* Figures: serif, lining, tabular. */
[data-theme="steel"] .app-body .stat dd, [data-theme="steel"] .pricing-price { font-family: var(--serif); font-weight: 500; font-variant-numeric: lining-nums tabular-nums; letter-spacing: 0; }
[data-theme="steel"] .app-body .ov-glance .stat dd { font-size: 1.8rem; }
/* The accent is a quiet steel, so links keep a hairline underline to read as links. */
[data-theme="steel"] .text-link { text-decoration: underline; text-decoration-color: var(--faint); text-underline-offset: 3px; }
[data-theme="steel"] .text-link:hover, [data-theme="steel"] a:hover { color: var(--text); text-decoration-color: var(--text); }
/* Hairlines carry the structure; hover strengthens the rule. */
[data-theme="steel"] .app-body .app-content .panel-card:hover, [data-theme="steel"] .app-body .app-content .stat-grid > *:hover,
[data-theme="steel"] .app-body .mod-card:hover { border-color: var(--border-strong); }
[data-theme="steel"] .app-body .side-link[aria-current="page"] { background: var(--accent-soft); box-shadow: inset 0 0 0 1px var(--border-strong); }
[data-theme="steel"] .app-body .side-link[aria-current="page"]::before { background: var(--text); }
[data-theme="steel"] .stat-ico, [data-theme="steel"] .qa-ico, [data-theme="steel"] .empty-icon, [data-theme="steel"] .app-body .mod-icon { background: transparent; color: var(--text-2); box-shadow: inset 0 0 0 1px var(--border-strong); }
[data-theme="steel"] .app-body .tag, [data-theme="steel"] .tag { font-family: var(--mono); }
[data-theme="steel"] .btn:not(.ghost):not(.danger):hover { background: var(--accent-hover); }
[data-theme="steel"] code.inline, [data-theme="steel"] pre.block { border-color: var(--border-strong); }
[data-theme="steel"] .chart .bar { fill: var(--accent); }
[data-theme="steel"] .chart .bar.zero { fill: var(--border-strong); }
/* Brand pieces inside the Discord mocks follow the palette: no leftover teal. */
[data-theme="steel"] .dc-avatar.bot { background: #c5cdc8; color: #0c0d0f; }
[data-theme="steel"] .dcx .dcx-av { background: #0c0d0f; color: #c5cdc8; box-shadow: inset 0 0 0 1px #3a3e43; }
[data-theme="steel"] .home-assurances .f-icon { stroke: #c5cdc8; }

/* ── Steel surface polish ───────────────────────────────────────────────── */
[data-theme="steel"] .live-pill { border-color: var(--border-strong); background: var(--bg-sunk); }
[data-theme="steel"] .callout { border-left-color: var(--accent); }
[data-theme="steel"] .home-step-n { font-family: var(--serif); }
`;
