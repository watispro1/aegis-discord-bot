/** Responsive breakpoints, touch targets and print styles. */
export const cssResponsive = String.raw`/* ── Responsive ─────────────────────────────────────────────────────── */
@media (max-width: 960px) {
  .hero { grid-template-columns: minmax(0, 1fr); gap: 2rem; padding-top: 2.5rem; }
  .split { grid-template-columns: minmax(0, 1fr); gap: 0; }
  .toc { display: none; }
  .toc-mobile { display: block; }
  .footer-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .footer-brand { grid-column: 1 / -1; }
}
@media (max-width: 640px) {
  body { font-size: 15.5px; }
  .section { padding: 2.25rem 0; }
  .page-head { padding: 1.75rem 0 1.25rem; margin-bottom: 1.5rem; }
  .examples li { align-items: stretch; }
  .toc-mobile ul { columns: 1; }
  .dc-embed { max-width: none; }
  .tabs { flex-wrap: nowrap; overflow-x: auto; margin-right: -1.25rem; padding-right: 1.25rem; padding-bottom: .25rem; }
  .tab { flex-shrink: 0; }
  .prose code, .legal code, .callout code.inline, .detail-list code.inline, .field-help code.inline { white-space: normal; overflow-wrap: anywhere; }
  .table-wrap code { white-space: nowrap; }
}

/* Phones and touch screens: 16px form text, so iOS Safari does not zoom in on focus. */
@media (max-width: 860px), (pointer: coarse) {
  .search input, .site-search-input-wrap input,
  .field input[type="text"], .field input[type="number"], .field select, .field textarea,
  .filter-bar input, .filter-bar select { font-size: 16px; }
}

@media print {
  .nav, footer.site, .site-search, .toc, .toc-mobile { display: none !important; }
  body { background: #fff; color: #000; }
}
`;
