/**
 * Settings search (/:guildId/settings/search): a fixed index of the
 * dashboard's settings, each with the words people use for it and the page
 * (and field, when there is one) it lives on. The page works without
 * JavaScript (a GET form); with it, dashboard-plus.js asks the .json route
 * for live results as you type. Pure data and matching; no I/O.
 */
import { MODULE_NAV, PAGE_LEADS } from "./views/layout";

export interface SettingEntry {
  title: string;
  /** Where it lives, as the sidebar names it. */
  page: string;
  /** Relative to /dashboard/:guildId, with a #field anchor when there is one. */
  href: string;
  /** Extra words that should find it (synonyms, command names). */
  words: string;
}

export interface SettingHit {
  title: string;
  page: string;
  href: string;
  detail: string;
}

/** Most results returned. */
export const SETTINGS_SEARCH_LIMIT = 12;
/** Longest query read. */
export const SETTINGS_SEARCH_MAX = 64;

const S = (title: string, page: string, href: string, words = ""): SettingEntry => ({
  title,
  page,
  href,
  words,
});

/** Individual settings, on top of every sidebar page (added below). */
const FIELDS: readonly SettingEntry[] = [
  S(
    "Log channel",
    "Logging",
    "/settings/logging#f-loggingChannelId",
    "audit log mod log channel events",
  ),
  S(
    "Turn logging on or off",
    "Logging",
    "/settings/logging#f-loggingEnabled",
    "audit log enable disable",
  ),
  S(
    "What to log (message edits, deletes, joins, roles, voice)",
    "Logging",
    "/settings/logging",
    "message edits deletes joins leaves roles channels voice categories",
  ),
  S(
    "Automatic timeouts, kicks and bans at warning counts",
    "Escalation",
    "/settings/escalation#f-enabled",
    "escalation punishment warn threshold strikes",
  ),
  S(
    "Warning expiry",
    "Escalation",
    "/settings/escalation#f-warnExpiryDays",
    "warnings expire days forget decay",
  ),
  S(
    "Blocked words",
    "Automod",
    "/settings/automod#f-words_list",
    "bad words swear filter profanity slurs banned words",
  ),
  S(
    "Link filter and allowed domains",
    "Automod",
    "/settings/automod#f-links_enabled",
    "links urls domains whitelist allowlist",
  ),
  S(
    "Invite filter",
    "Automod",
    "/settings/automod#f-invites_enabled",
    "discord invites advertising servers",
  ),
  S("Mention limit", "Automod", "/settings/automod#f-mentions_enabled", "mass mention ping spam"),
  S(
    "Spam (message rate) limit",
    "Automod",
    "/settings/automod#f-spam_enabled",
    "flood rate limit slowmode fast messages",
  ),
  S(
    "Duplicate messages",
    "Automod",
    "/settings/automod#f-duplicates_enabled",
    "repeat copy paste same message",
  ),
  S("Caps filter", "Automod", "/settings/automod#f-caps_enabled", "capitals uppercase shouting"),
  S(
    "Emoji walls and zalgo",
    "Automod",
    "/settings/automod#f-emoji_enabled",
    "emoji spam zalgo text",
  ),
  S(
    "Automod timeout length",
    "Automod",
    "/settings/automod#f-timeoutMinutes",
    "mute duration minutes",
  ),
  S(
    "Welcome message and channel",
    "Welcome & Goodbye",
    "/settings/welcome#f-welcomeEnabled",
    "greet join message new members",
  ),
  S(
    "Auto role for new members",
    "Welcome & Goodbye",
    "/settings/welcome#f-welcomeRoleId",
    "autorole join role default role",
  ),
  S(
    "Goodbye message",
    "Welcome & Goodbye",
    "/settings/goodbye#f-goodbyeEnabled",
    "leave message farewell",
  ),
  S(
    "Ticket transcripts",
    "Tickets",
    "/settings/tickets#f-transcriptLogging",
    "support transcript log channel",
  ),
  S("Ticket auto-close", "Tickets", "/settings/tickets#f-autoCloseHours", "inactive close hours"),
  S(
    "Verification role and challenge",
    "Verification",
    "/settings/verification#f-verifiedRoleId",
    "verify captcha gate member role",
  ),
  S(
    "Kick members who never verify",
    "Verification",
    "/settings/verification#f-kickUnverifiedMinutes",
    "unverified kick timeout",
  ),
  S(
    "Starboard channel and threshold",
    "Starboard",
    "/settings/starboard#f-threshold",
    "stars reactions highlights hall of fame",
  ),
  S(
    "Economy currency, daily and work pay",
    "Economy",
    "/economy",
    "coins money currency daily work shop balance",
  ),
  S("Shop items", "Economy", "/economy", "shop store buy items role rewards"),
  S("top.gg vote bonus switch", "Votes", "/votes", "topgg vote reward bonus coins streak"),
  S("Staff digest schedule", "Staff digest", "/digest", "weekly report summary"),
  S("Trust Score settings", "Trust Score", "/trust", "risk score new accounts"),
  S(
    "Incident Mode (raid lockdown)",
    "Incident Mode",
    "/incident",
    "raid lockdown slowmode emergency",
  ),
  S("Turn modules on or off", "Modules & backup", "/tools", "modules enable disable features"),
  S(
    "Export or import settings",
    "Modules & backup",
    "/tools",
    "backup export import json copy settings",
  ),
  S("ModMail", "ModMail", "/modmail", "dm staff inbox threads"),
  S(
    "Moderator activity by action type",
    "Mod team",
    "/modteam",
    "staff moderators leaderboard actions stats",
  ),
];

/** Every sidebar page, then the individual settings. */
export function settingsIndex(): SettingEntry[] {
  const pages = MODULE_NAV.flatMap((g) =>
    g.items.map((i) =>
      S(
        i.label,
        g.group,
        i.href || "/",
        `${i.key} ${(PAGE_LEADS[i.key] ?? "").replace(/<[^>]*>/g, "")}`,
      ),
    ),
  );
  return [...pages, ...FIELDS];
}

/** The query as read: trimmed, collapsed, capped; "" when there is nothing to search for. */
export function settingsQuery(raw: unknown): string {
  return typeof raw === "string"
    ? raw.replace(/\s+/g, " ").trim().slice(0, SETTINGS_SEARCH_MAX)
    : "";
}

const words = (s: string) =>
  s
    .toLowerCase()
    .split(/[^a-z0-9.]+/)
    .filter(Boolean);

/**
 * Every word of the query must start a word in the entry (so "warn exp"
 * finds "Warning expiry"); title matches rank above page and synonym matches.
 */
export function searchSettings(
  query: string,
  guildId: string,
  index: readonly SettingEntry[] = settingsIndex(),
): SettingHit[] {
  const q = words(query);
  if (!q.length) return [];
  const scored: Array<{ e: SettingEntry; score: number; i: number }> = [];
  index.forEach((e, i) => {
    const title = words(e.title),
      rest = words(`${e.page} ${e.words}`);
    let score = 0;
    for (const w of q) {
      if (title.some((t) => t === w)) score += 4;
      else if (title.some((t) => t.startsWith(w))) score += 3;
      else if (rest.some((t) => t.startsWith(w))) score += 1;
      else return;
    }
    scored.push({ e, score, i });
  });
  const seen = new Set<string>();
  return scored
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .filter(({ e }) => (seen.has(e.title + e.href) ? false : (seen.add(e.title + e.href), true)))
    .slice(0, SETTINGS_SEARCH_LIMIT)
    .map(({ e }) => ({
      title: e.title,
      page: e.page,
      href: `/dashboard/${guildId}${e.href === "/" ? "" : e.href}`,
      detail: e.page,
    }));
}
