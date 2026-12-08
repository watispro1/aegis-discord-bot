# Public website QoL (4.2)

Plain-English notes for the integrator. One line per user-visible improvement.

## Site search (Ctrl/Cmd+K)

1. Typing a leading slash works: "/ban" now finds /ban (it used to find nothing).
2. Small typos still find the command: "bna" finds /ban, "tikcet" finds /ticket.
3. Every guide section is searchable (Automod, Escalation, Welcome messages…) and opens at that section.
4. Pages answer to everyday words: "uptime" finds Status, "billing" finds Pricing; Premium and Home are listed.
5. The best-matching group comes first, so an exact command beats a page that only mentions it.
6. The part of each result that matches what you typed is highlighted.
7. No matches now offers "Try instead": a near command, a full command-reference search, and Fix a problem.
8. Enter with no matches searches the command reference for what you typed.
9. Ctrl/Cmd+Enter opens the chosen result in a new tab; Page Up/Page Down jump through long lists.
10. Recent searches have a Clear button.
11. If the command list can't load (offline), search says so instead of showing "Searching…" forever.
12. Tab stays inside the search dialog, and screen readers hear the result count and the highlighted result.
13. Ctrl/Cmd+K on an open, empty search closes it; on a filled one it selects the text.

### Technical
- `src/web/client/core.ts`: `docsSearchIndex()` (from `DOC_GROUPS`, inlined into site.js), `normaliseQuery`, `editDistance` (counts swaps), group ranking, `markMatch`, `appendNoResults`, `clearRecent`, `commandsFailed`, focus trap, `announce`.
- `src/web/layout.ts`: `#site-search-status` live region, combobox/`aria-activedescendant`, `aria-keyshortcuts`.

## Header, menus and themes

14. The mobile menu locks the page behind it, so it no longer scrolls underneath.
15. The mobile menu closes when you tap outside it, and when the window widens to desktop size.
16. Opening the mobile menu moves focus to its first link.
17. Coming back with the Back button no longer leaves the menu, search or a dropdown stuck open.
18. Help, Updates and More menus work with the arrow keys (and Home/End); tabbing away closes them.
19. The theme picker works with the arrow keys too.
20. Picking a theme in one tab switches every other open Thalor tab.

### Technical
- `src/web/client/core.ts`: `setNav`/`closeMobileNav`, `html.nav-open`, `matchMedia('(min-width: 1041px)')`, `pageshow` reset, dropdown key and focusin handlers.
- `src/web/client/theme.ts`: picker arrow keys, `storage` listener. `src/web/theme/siteQol.ts`: scroll lock.

## Every page

21. Section titles on every page get a # link; clicking it also copies the link to that section.
22. Long pages show a round "Back to top" button once you are two screens down.
23. Links to other sites carry a small ↗ and tell screen readers they leave the site.
24. Pressing / focuses the page's own filter (changelog, fixes, docs) or opens site search.
25. Printing opens folded sections first, hides buttons, shows external link addresses, and keeps cards whole.
26. Pages printed from Dark, Steel or Glass come out in the light palette instead of grey-on-white.
27. "Skip to content" now really moves keyboard focus to the page content.
28. Jumps within a page scroll smoothly, unless the device asks for reduced motion.
29. If copying fails, a message says how to copy by hand instead of failing silently.

### Technical
- New `src/web/client/siteExtras.ts` (part of site.js, skipped on dashboard `app-body` pages) and `src/web/theme/siteQol.ts`.
- `layout.ts`: `<main tabindex="-1">`. `client/commands.ts`: `copyText` fallback reports failure. `client/widgets.ts`: FAQ toggle waits while printing.

## Commands page

30. New "✦ Premium limits" filter shows the 9 commands whose limits Premium raises (shareable ?premium=1, works without JS).
31. Those commands carry a ✦ Premium tag, and their card says exactly what Premium changes (e.g. 100 instead of 50).
32. Category chips show how many commands match your current search; empty ones get a dashed outline.
33. The Pinned, Has subcommands and Autocomplete chips show their counts.
34. Filtering to Pinned with nothing pinned explains how to pin instead of "no results".

### Technical
- `src/web/pages/commandFilter.ts`: `premiumNotes`, `hasPremiumLimit`, `premium` in `CommandFilter`/`filterHref`.
- `src/web/pages/commands.ts`: `data-premium`, chip counts, `.cmd-premium-note`. `src/web/client/commands.ts`: `flags.premium`, `catCounts`, `data-pin-count`.

## Changelog

35. Filter a changelog by change type (Added, Fixed, Security…), with counts; the choice is kept in the URL (?type=fixed).
36. A "Go to" menu jumps straight to any version (on phones it replaces the long folded version list).
37. Every release has a Copy link button.

### Technical
- `src/web/pages/changelog.ts`: `kindOptions`, `#cl-type`, `#cl-jump`, `.release-copy`. `src/web/client/changelog.ts`: type and jump handlers, `?type=` sync.

## Status page

38. The browser tab title shows "⚠ Degraded" or "✕ Outage" while something is wrong, and updates live.
39. When your own connection drops, the page says you are offline (not that Thalor is down) and re-checks when you're back.
40. Each monitoring endpoint and badge has a Copy URL button with the full address.
41. Status badge images load lazily. The home page's live numbers pause while the tab is in the background.

### Technical
- `src/web/pages/status.ts`: `data-status`, `endpointCopy`, lazy `<img>`. `src/web/client/status.ts`: `syncTitle`, `navigator.onLine`, `online` listener. `src/web/client/widgets.ts`: hidden-tab pause.

## Pricing and Premium

42. Pricing cards now use the real limits from the bot (they were typed by hand), including blocked words and case history.
43. One comparison table on /pricing and /premium: how much more Premium gives (2×, +2), "+25%" daily bonus, the leaderboard perk.
44. The Premium card no longer shows its sale status twice.

### Technical
- `src/web/pages/pricing.ts`: `limitText`, `limitGain`, `limitRowsHtml` (read from `PREMIUM_LIMITS`), reused by `premium.ts`.

## Help, FAQ and 404

45. Fix a problem: the filter matches every word in any order, shows a count, clears with Escape or a button, and keeps ?q= in the URL.
46. FAQ answers can be linked to directly (e.g. /pricing#faq-is-thalor-really-free) and open on arrival.
47. The 404 page guesses guide sections (/docs/tickets → the Tickets guide) and near-miss commands (/bann → /ban).
48. The 404 search box is pre-filled from the address you tried.
49. The 404 page no longer suggests opening a GitHub issue (the repository is private).

### Technical
- `src/web/notFound.ts`: `extraSuggestions`, `searchWordFromPath`, `editDistance` counts swaps. `src/web/pages/fallback.ts` merges them.
- `src/web/pages/shared.ts`: `faqId`, ids in `faqBlock`. `src/web/pages/troubleshooting.ts` + `client/widgets.ts`: filter count and URL.

## Footer and sharing

50. The footer marks the page you're on, links Thalor Premium, and swaps the duplicate support link for "Report a security issue".
51. Page descriptions over 160 characters were shortened so search results show them whole; link previews get image alt text.

### Technical
- `src/web/layout.ts`: footer `flink` with `aria-current`, `og:locale`, `twitter:image:alt`. Descriptions in `features.ts`, `docs.ts`, `why.ts`, `refunds.ts`.

## Tests

- New `tests/siteQol42.test.ts`; `tests/sitePagesRedesign.test.ts` updated for the `premium` filter field.
