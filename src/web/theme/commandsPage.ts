/** /commands reference (pages/commands.ts): filter bar, category jump list, command entries. */
export const cssCommandsPage = String.raw`/* ── Commands reference ─────────────────────────────────────────────── */
.cref-head { padding: 2rem 0 1rem; }
.cref-head h1 { margin-bottom: .5rem; }
.cref-head .lead { max-width: 68ch; }

.cref-bar {
  display: grid; grid-template-columns: minmax(0, 2fr) minmax(0, 1fr) minmax(0, 1fr); gap: .75rem 1rem; align-items: end;
  position: sticky; top: calc(var(--nav-h) + env(safe-area-inset-top)); z-index: 5;
  margin: 1.5rem 0 1rem; padding: .75rem 0; background: var(--bg); border-bottom: 1px solid var(--border);
}
.cref-field { display: flex; flex-direction: column; gap: .25rem; min-width: 0; }
.cref-field label { font: 500 .75rem/1.4 var(--mono); color: var(--muted); text-transform: uppercase; letter-spacing: .05em; }
.cref-field input, .cref-field select {
  width: 100%; min-height: 44px; padding: .45rem .7rem; font: inherit; font-size: 1rem; color: var(--text);
  background: var(--surface); border: 1px solid var(--border-strong); border-radius: var(--r);
}
.cref-field input:focus-visible, .cref-field select:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; border-color: var(--accent); }
.cref-actions { grid-column: 1 / -1; display: flex; flex-wrap: wrap; align-items: center; gap: .5rem 1rem; }
.cref-check { margin: 0; padding: 0; align-items: center; font-size: .9rem; color: var(--text-2); }
.cref-check input { margin: 0; }
.cref-count { margin-left: auto; font: 400 .85rem var(--mono); color: var(--muted); }

.cref-cats ul { list-style: none; margin: 0 0 1.5rem; padding: 0; display: flex; flex-wrap: wrap; gap: .4rem; }
.cref-cats li { margin: 0; }
.cref-cats a {
  display: inline-flex; align-items: center; gap: .35rem; min-height: 36px; padding: .2rem .7rem;
  border: 1px solid var(--border); border-radius: 999px; color: var(--text-2); text-decoration: none; font-size: .88rem;
}
.cref-cats a:hover { border-color: var(--accent); color: var(--text); }
.cref-n { font: 400 .78rem var(--mono); color: var(--muted); }
.cref-filtered { margin: 0 0 1rem; font-size: .9rem; color: var(--muted); }

.cref-group { margin: 0 0 2.5rem; scroll-margin-top: calc(var(--nav-h) + 9rem); }
.cref-group[hidden], .cref-cmd[hidden] { display: none; }
.cref-group h2 { font-size: 1.2rem; margin: 0; padding-bottom: .4rem; border-bottom: 1px solid var(--border-strong); }
.cref-blurb { margin: .5rem 0 .25rem; color: var(--muted); font-size: .92rem; }
.cref-self { color: inherit; text-decoration: none; }
.cref-self:hover { color: var(--accent); }

.cref-cmd { border-bottom: 1px solid var(--border); scroll-margin-top: calc(var(--nav-h) + 9rem); }
.cref-cmd > summary {
  display: grid; grid-template-columns: minmax(8rem, auto) minmax(0, 1fr) auto; gap: .25rem 1rem; align-items: baseline;
  padding: .75rem .5rem; min-height: 44px; cursor: pointer; list-style: none;
}
.cref-cmd > summary::-webkit-details-marker { display: none; }
.cref-cmd > summary::after { content: "+"; grid-column: 3; grid-row: 1; font-family: var(--mono); color: var(--muted); justify-self: end; }
.cref-cmd[open] > summary::after { content: "\2212"; }
.cref-cmd > summary:hover { background: var(--bg-sunk); }
.cref-cmd > summary:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
.cref-name { font: 600 .95rem var(--mono); color: var(--text); overflow-wrap: anywhere; }
.cref-desc { color: var(--text-2); font-size: .92rem; }
.cref-meta { grid-column: 2; display: flex; flex-wrap: wrap; gap: .3rem; }
.cref-access { display: inline-block; padding: 0 .45rem; border: 1px solid currentColor; border-radius: 3px; font: 600 .7rem/1.6 var(--mono); text-transform: uppercase; letter-spacing: .04em; }
.cref-access-everyone { color: var(--ok); }
.cref-access-moderator { color: var(--warn); }
.cref-access-admin { color: var(--danger); }
.cref-cmd.flash > summary, .cref-sub.flash { background: var(--accent-soft); }

.cref-body { padding: .25rem .5rem 1.25rem; display: grid; grid-template-columns: minmax(0, 1fr); gap: .9rem; }
.cref-body > * { min-width: 0; margin: 0; }
.cref-facts {
  display: grid; grid-template-columns: repeat(auto-fit, minmax(min(11rem, 100%), 1fr)); gap: .5rem 1.25rem;
  padding: .7rem .85rem; border: 1px solid var(--border); border-radius: var(--r); background: var(--surface);
}
.cref-facts dt { font: 500 .72rem/1.4 var(--mono); color: var(--muted); text-transform: uppercase; letter-spacing: .05em; }
.cref-facts dd { margin: .1rem 0 0; font-size: .9rem; color: var(--text-2); overflow-wrap: anywhere; }
.cref-note { color: var(--muted); font-size: .85rem; }
.cref-premium { font-size: .9rem; color: var(--text-2); }

.cref-group-label { font: 600 .78rem/1.4 var(--mono); color: var(--muted); text-transform: uppercase; letter-spacing: .05em; margin-top: .5rem; }
.cref-sub { border-top: 1px solid var(--border); padding: .75rem 0 .25rem; scroll-margin-top: calc(var(--nav-h) + 9rem); }
.cref-sub h3 { font-size: .98rem; margin: 0 0 .2rem; }
.cref-sub h3 code { overflow-wrap: anywhere; }
.cref-sub > p { margin: 0 0 .5rem; color: var(--text-2); font-size: .92rem; }
.cref-usage { display: flex; flex-wrap: wrap; align-items: center; gap: .5rem; }
.cref-usage code { font-size: .85rem; padding: .35rem .55rem; background: var(--bg-sunk); border: 1px solid var(--border); border-radius: var(--r); overflow-wrap: anywhere; }
.cref-usage i { font-style: normal; color: var(--muted); }
.cref-optional { color: var(--muted); }
.cref-opts, .cref-examples { list-style: none; margin: .5rem 0 0; padding: 0; }
.cref-opts li { display: flex; flex-wrap: wrap; align-items: baseline; gap: .2rem .5rem; padding: .4rem 0; border-top: 1px dashed var(--border); margin: 0; font-size: .9rem; }
.cref-opts li:first-child { border-top: 0; }
.cref-type { font: 400 .78rem var(--mono); color: var(--muted); }
.cref-req { font: 600 .7rem var(--mono); color: var(--accent); text-transform: uppercase; letter-spacing: .04em; }
.cref-odesc { flex: 1 1 18rem; color: var(--text-2); }
.cref-none { color: var(--muted); font-size: .9rem; }
.cref-examples li { display: flex; flex-wrap: wrap; align-items: center; gap: .5rem; margin: 0 0 .35rem; }
.cref-examples code { font-size: .85rem; overflow-wrap: anywhere; }
.cref-links { display: flex; flex-wrap: wrap; gap: .5rem; }
/* Website 1.3.0: New and Popular quick links, and the New badge. */
.cref-quick { display: flex; flex-wrap: wrap; align-items: center; gap: .4rem .6rem; margin: 0 0 1rem; }
.cref-quick ul { list-style: none; margin: 0; padding: 0; display: flex; flex-wrap: wrap; gap: .4rem; }
.cref-quick li { margin: 0; }
.cref-quick-label { margin: 0; font: 600 .72rem var(--mono); text-transform: uppercase; letter-spacing: .05em; color: var(--muted); }
.cref-quick-link { display: inline-flex; align-items: center; gap: .35rem; min-height: 2.25rem; padding: .25rem .6rem; border: 1px solid var(--border); border-radius: var(--r); font: 500 .85rem var(--mono); color: var(--text-2); text-decoration: none; }
.cref-quick-link:hover, .cref-quick-link:focus-visible { border-color: var(--accent); color: var(--text); }
.tag.tag-new { color: var(--ok, var(--accent)); border-color: currentColor; }
.cref-foot { margin: 2rem 0 1rem; padding-top: 1rem; border-top: 1px solid var(--border); font-size: .9rem; color: var(--text-2); }

@media (max-width: 720px) {
  .cref-bar { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); position: static; }
  .cref-search { grid-column: 1 / -1; }
  .cref-cmd > summary { grid-template-columns: minmax(0, 1fr) auto; padding: .7rem .25rem; }
  .cref-cmd > summary::after { grid-column: 2; }
  .cref-desc, .cref-meta { grid-column: 1 / -1; }
  .cref-body { padding: .25rem .25rem 1rem; }
}
@media (max-width: 380px) {
  .cref-bar { grid-template-columns: minmax(0, 1fr); }
}
@media print {
  .cref-bar, .cref-cats, .cref-quick, .cref-links, .cref-usage .copy-btn, .cref-examples .copy-btn { display: none; }
}
`;
