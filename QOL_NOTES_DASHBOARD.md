# Dashboard QoL notes (4.2.0 batch, branch `qol/dashboard`)

Integrator: fold these into DASHBOARD_CHANGELOG.md. No versions were bumped.

## Signing in and sessions

1. Opening a dashboard link while signed out now brings you back to that exact page after you log in with Discord.
2. The landing page says "Log in to continue" when you arrived from a dashboard link, so it's clear where you'll end up.
3. Already signed in in another tab? A shared /dashboard?next= link goes straight to the page instead of the server list.
4. If your session ended while you were saving a form, "Log in with Discord" now returns you to the page that form was on.
5. A bar warns you ten minutes before your dashboard session ends, so you can save first.
6. Once a session has ended, the bar says so plainly and offers a re-login that comes back to the same page.
7. The account menu shows when your current session ends if you stop using the dashboard.
8. "Sign out everywhere" now asks you to confirm before signing out every device, this one included.

### Technical
- New `src/web/dashboard/returnTo.ts` (`safeReturnPath`, `returnPathFromReferer`, `loginHref`; dashboard paths only, no open redirect).
- `routes/auth.ts`: `/login?next=` stores the path in a short-lived `aegis_next` / `__Host-aegis_next` cookie (HttpOnly, Lax, state TTL); `/callback` re-validates it, clears it and redirects there.
- `routes/context.ts`: `requireSession` redirects GETs to `/dashboard?next=…`; 401 form page uses the Referer; `sessionEndsAt()`; `Viewer.sessionEndsAt`.
- `routes/picker.ts`, `views/public.ts` (`renderLanding(cfg, error, next)`), `views/layout.ts` (`data-session-ends`), `views/appChrome.ts` (session bar, user menu line, confirm on logout-all), `clientPolish.ts`.

## Errors

9. Error pages for temporary problems (rate limit, outage, server error) have a "Try again" button that reloads the same page.
10. An error inside a server offers "Back to this server" next to "Back to your servers".
11. A refused form (expired form, bad request, too many saves) offers "Back to the form" to return to the page you were on.
12. Server-error pages link the support server and show the error time (UTC) to quote when asking for help.
13. A mistyped or outdated dashboard address inside a server now shows a dashboard "No such page" with the way back to the server.

### Technical
- `routes/context.ts` `errorPageLinks(req, status)` used by `fail()` (via `res.req`) and the rate limiter; `views/public.ts` `renderError` gains `retryHref`, `serverHref`, `backHref`, `at`.
- `router.ts`: GET `/:guildId/{*rest}` catch-all after every route group, behind `guildGet`.

## Navigation and keyboard

14. Every server page's browser tab title now names the server (case and appeal pages included), so open tabs can be told apart.
15. New shortcuts: G then P, L, U or I opens Appeals, Logging, Automod or Incident Mode; G then H opens your server list.
16. N and P move to the next or previous page of a list (cases, appeals, activity and others).
17. "/" focuses the page's table filter, or the search box when the page has none.
18. Esc in a table search box clears it and shows every row again.
19. The Jump-to palette (Ctrl+K) lists the pages you opened recently first.
20. Closing the palette or the shortcuts list puts keyboard focus back where it was.
21. Cancelling a confirmation dialog returns focus to the button that opened it.
22. The keyboard shortcuts list includes all the new shortcuts.

### Technical
- `views/layout.ts` `shell()` title; `clientRedesign.ts` (`GO` map, `g h`, `n`/`p` over `.pager a[data-pager]`); `clientQol.ts` ("/" fallback); `clientPalette.ts` (recent pages from `aegis.dash.recent`, max 6, written by `clientPolish.ts`); `client.ts` `askConfirm` focus return; `views/appChrome.ts` shortcut list.

## Lists, tables and paging

23. Lists now have "Newest" and "Oldest" links as well as Newer and Older.
24. Long lists get a "Go to page" box; on Cases it keeps your filter.
25. Appeals paging keeps the status tab you were on.
26. Lists paged in the browser get a "Show all" button next to "Show more".
27. Member names in case and appeal tables link to that member's page.
28. Long case reasons that are cut off in the table show in full when you hover them.

### Technical
- `views/parts.ts` `pagerNav(…, { hidden })` (data-pager keys, GET jump form); `views/cases.ts` uses it (`casesHidden`); `views/appeals.ts`; `views/moduleKit.ts` `listFoot` + `clientModulePages.ts` (`data-all-for`); `views/overviewParts.ts` `caseRows`.

## Cases

29. Fixed: unban cases were shown with the red ban badge; they now show as a lifted ban.
30. Revoking asks with the case ID, the action and the member's name, so you know exactly what you're revoking.
31. A case page links to the member's page, their Discord profile, and every case that moderator handled.
32. "Copy link to this case" copies the full address to share with other staff.
33. The Member ID and Moderator ID filters say what's wrong before searching when the ID isn't 17 to 20 digits.
34. When a filter matches nothing, the message spells out the filter (type, member, dates, reason words) so it's easy to loosen.

### Technical
- `views/overviewParts.ts` `actionBadgeClass` (exported); `views/cases.ts` (`describeFilter`); `views/layout.ts` `discordUserLink`, `copyLink`; `clientQol.ts` `data-copy-href`.

## Appeals

35. Approve and Deny confirmations name the appeal code and the member.
36. An appeal page links to the member's page and their Discord profile.
37. "Copy link to this appeal" copies the full address.

### Technical
- `views/appeals.ts`.

## Activity

38. Fixed: member actions taken from the dashboard showed raw codes like "member.ban"; they now read "Banned a member" and so on.
39. Fixed: ModMail block and unblock entries showed raw codes; they now read in plain English.
40. ModMail, staff digest and Get started changes now sit under the right filter chip instead of "Other".
41. Download the activity log (newest 2,000 changes) as CSV; the export itself is recorded.
42. The "Who" name links to that person's member page.

### Technical
- `views/activity.ts` (`AUDIT_LABELS`, `AUDIT_GROUPS`); new `activityCsv.ts` (`activityToCsv`, `ACTIVITY_EXPORT_MAX` = 2000); `routes/activity.ts` GET `/:guildId/activity/export.csv` behind `exportLimit`.

## Members and search

43. The member action confirmation names the action you picked and the member ("Ban: Alex? …").
44. The timeout length is only editable when the action is a timeout.
45. The action reason shows a character counter.
46. A member's page links to their Discord profile and all their cases, and has "Copy link" to share it.
47. Pasting a mention (<@id>) or a Discord profile link into search now finds that user; "@name" searches the name.
48. Searching a user ID offers their member page, their cases and the cases they handled.
49. Search results show how many were found, per group.
50. A search with no results offers to look the text up as a member instead.

### Technical
- `views/members.ts`; `extrasValidation.ts` `searchQuery`; `clientPolish.ts` (`data-confirm-template`/`data-confirm-select`, `data-only-when`).

## ModMail

51. Download any transcript as a plain-text file, from the transcript page or the list.
52. An open conversation's transcript page links straight to its thread in Discord, and to the member's page.
53. Unblock confirmations name the member.
54. The block box checks the user ID before sending and explains the format.
55. Member names in the open and closed conversation lists link to their member page.

### Technical
- `routes/modmail.ts` GET `/:guildId/modmail/:ticketId/transcript.txt` (export rate limit, audited as `modmail.transcript.download`), uses `transcriptText()`; `views/modmail.ts`.

## Settings and forms

56. Saving a settings page names what was saved ("Logging settings saved.") instead of a generic "Saved".
57. The module on/off switch says what it turned on or off.
58. Saving with no changes says "Nothing had changed" instead of pretending to save.
59. The unsaved-changes bar names the fields you changed ("Log channel, Moderation actions and 2 more").
60. Flipping the module switch with unsaved edits below now warns that those edits will be lost (no second browser prompt).
61. Ctrl/⌘+S with nothing changed tells you there's nothing to save.
62. "Discard" confirms with a short note that the form is back to what's saved.
63. Required fields carry a visible * mark.
64. Welcome and goodbye messages get buttons that insert {user}, {username}, {server} and {count} at the cursor.
65. Channel pickers get an "Open in Discord" link for the channel you picked.
66. The button you pressed reads "Working…" while the action is sent, so it's clear something is happening.

### Technical
- `views/notices.ts` `noticeFor()` (`saved-<section>`, `on-/off-<section>`, `unchanged`); `routes/settings.ts` `settingsNotice()`; `views/layout.ts` `notice()`.
- `views/appChrome.ts` `[data-unsaved-fields]`; `views/form.ts` `Form.mark`, `insertButtons`, `MESSAGE_TOKENS`; `views/settings.ts`; `clientPolish.ts`.

## Overview

67. The Members, Warnings and Open tickets cards now open the page behind them.
68. The "Thalor's role is missing permissions" warning links to the list of what Thalor needs.
69. The hidden-channels note links to how to fix it.

### Technical
- `views/overview.ts`; `views/overviewParts.ts` `CheckItem.linkLabel`.

## Premium

70. The Premium summary shows when it renews or ends as "in 12 days", with the exact date underneath.
71. A failed renewal shows when the grace period ends.
72. The summary says how Premium was bought (Discord, the website or alpha access) and since when.

### Technical
- `views/premium.ts` `premiumSource()`.

## Copying, offline and accessibility

73. Fixed: icon-only copy buttons lost their icon after the first copy.
74. Copy buttons tell screen readers "Copied" (or that copying failed).
75. If the browser blocks copying, the button says so and how to copy by hand.
76. Going offline shows a bar, and forms aren't sent into the void; a toast says when you're back online.
77. Screen readers hear "20 characters left" and "over the limit" as you type in limited fields.
78. Row buttons such as "Review" and "Transcript" now tell screen readers which appeal or conversation they open.
79. Buttons, chips, copy buttons and pager links are at least 44px tall on touch screens.
80. The pager wraps neatly on phones.

### Technical
- `clientQol.ts` (copy handler rewrite, live region); `clientPolish.ts`; new `src/web/theme/dashboardPolish.ts`, appended inside `cssDashboardRevamp` (no theme/index.ts change).

## Tests

- New `tests/dashboardQol42.test.ts` (return-to login end to end, error links, notices, pager, activity CSV route, search parsing, 404 page, script and CSS hooks).
- Updated for the new behaviour: `dashboardAuthz`, `dashboardModules`, `dashboardRoutes`, `dashboardSessions`, `dashboardModulePages`, `dashboardRevamp` tests.
