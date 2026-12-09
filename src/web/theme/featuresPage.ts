/** /features (pages/features.ts): headline cards, wrapping section nav, feature lists and tables. */
export const cssFeaturesPage = String.raw`/* ── Features ───────────────────────────────────────────────────────── */
.feat-head { padding: 2rem 0 1rem; }
.feat-head h1 { margin-bottom: .5rem; }
.feat-head .lead { max-width: 70ch; }
.feat-head .btn-row { margin-top: 1rem; }

.feat-hls { list-style: none; padding: 0; margin: 1.5rem 0 2rem; display: grid; grid-template-columns: repeat(auto-fit, minmax(min(16rem, 100%), 1fr)); gap: 1rem; }
.feat-hl { margin: 0; }
.feat-hl a {
  display: flex; flex-direction: column; gap: .45rem; height: 100%; padding: 1.15rem;
  border: 1px solid var(--border); border-top: 3px solid var(--accent); border-radius: var(--r); color: inherit; text-decoration: none;
}
.feat-hl a:hover, .feat-hl a:focus-visible { border-color: var(--accent); }
.feat-hl strong { font-size: 1.1rem; }
.feat-hl span { color: var(--text-2); font-size: .92rem; }

.feat-nav { margin: 0 0 2rem; padding: .6rem 0; border-bottom: 1px solid var(--border); }
.feat-nav ul { list-style: none; margin: 0; padding: 0; display: flex; flex-wrap: wrap; gap: .4rem; }
.feat-nav li { margin: 0; }
.feat-nav a {
  display: inline-flex; align-items: center; min-height: 36px; padding: .2rem .75rem;
  border: 1px solid var(--border); border-radius: 999px; color: var(--text-2); text-decoration: none; font-size: .88rem;
}
.feat-nav a:hover { border-color: var(--accent); color: var(--text); }

.feat-section { margin: 0 0 3rem; scroll-margin-top: calc(var(--nav-h) + 1rem); }
.feat-section h2 { font-size: 1.35rem; margin: 0 0 .35rem; }
.feat-lead { color: var(--text-2); max-width: 70ch; margin: 0 0 1.25rem; }
.feat-list { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(min(20rem, 100%), 1fr)); gap: 1rem; }
.feat-item {
  margin: 0; padding: 1.1rem 1.15rem; display: flex; flex-direction: column; gap: .6rem;
  border: 1px solid var(--border); border-radius: var(--r); background: var(--surface); scroll-margin-top: calc(var(--nav-h) + 1rem);
}
.feat-item > p { margin: 0; color: var(--text-2); font-size: .94rem; }
.feat-item-head { display: flex; align-items: center; gap: .6rem; }
.feat-item-head h3 { font-size: 1.02rem; margin: 0; }
.feat-cmds { list-style: none; padding: 0; margin: auto 0 0; display: flex; flex-wrap: wrap; gap: .35rem; }
.feat-cmds li { margin: 0; }
.feat-cmds a, .feat-cmds li > code { display: inline-flex; align-items: center; min-height: 32px; padding: 0 .55rem; border: 1px solid var(--border); border-radius: 999px; background: var(--bg-sunk); text-decoration: none; }
.feat-cmds code { font-size: .8rem; overflow-wrap: anywhere; background: none; border: 0; padding: 0; }
.feat-cmds a:hover, .feat-cmds a:focus-visible { border-color: var(--accent); }
.feat-item .feat-dash { font-size: .85rem; color: var(--muted); }

.feat-table { width: 100%; border-collapse: collapse; }
.feat-table th, .feat-table td { text-align: left; padding: .55rem .6rem; border-bottom: 1px solid var(--border); vertical-align: top; }
.feat-table thead th { font: 500 .75rem/1.4 var(--mono); color: var(--muted); text-transform: uppercase; letter-spacing: .05em; }
.feat-table tbody th { font-weight: 500; }

@media (max-width: 640px) {
  .feat-item { padding: 1rem; }
  .feat-hl a { padding: 1rem; }
}
`;
