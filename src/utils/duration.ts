/**
 * Short duration strings used by /remindme: "<number><unit>" where unit is
 * s, m, h, d or w (case-insensitive, optional whitespace before the unit).
 */
const UNIT_SECONDS: Record<string, number> = { s: 1, m: 60, h: 3600, d: 86400, w: 604800 };

/** Parse "30m", "2h", "1w"… into seconds. Returns null for anything else. */
export function parseDuration(raw: string): number | null {
  const match = raw.trim().match(/^(\d+)\s*(s|m|h|d|w)$/i);
  if (!match) return null;
  const n = parseInt(match[1], 10);
  const seconds = n * UNIT_SECONDS[match[2].toLowerCase()];
  return Number.isSafeInteger(seconds) ? seconds : null;
}

/** Compact human label for a number of seconds ("45s", "5m 30s", "3h", "2d", "1w"). */
export function formatDuration(seconds: number): string {
  if (seconds < 60)    return `${seconds}s`;
  if (seconds < 3600)  return `${Math.floor(seconds / 60)}m ${seconds % 60 > 0 ? `${seconds % 60}s` : ""}`.trim();
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h`;
  if (seconds < 604800) return `${Math.floor(seconds / 86400)}d`;
  return `${Math.floor(seconds / 604800)}w`;
}

const FRIENDLY_UNITS: Record<string, number> = {
  s: 1, sec: 1, secs: 1, second: 1, seconds: 1,
  m: 60, min: 60, mins: 60, minute: 60, minutes: 60,
  h: 3600, hr: 3600, hrs: 3600, hour: 3600, hours: 3600,
  d: 86400, day: 86400, days: 86400,
  w: 604800, wk: 604800, wks: 604800, week: 604800, weeks: 604800,
  mo: 2_592_000, month: 2_592_000, months: 2_592_000,
  y: 31_536_000, yr: 31_536_000, year: 31_536_000, years: 31_536_000,
};

/** The unit below each unit, for a trailing bare number: "1h30" is 1h 30m, "2m30" is 2m 30s. */
const NEXT_UNIT: Record<number, number> = { 3600: 60, 60: 1, 86400: 3600, 604800: 86400 };

/** Spelled-out phrases rewritten to number+unit before parsing. */
const PHRASES: Array<[RegExp, string]> = [
  [/\bhalf an? hour\b/g, "30m"],
  [/\bhalf a day\b/g, "12h"],
  [/\ban? (second|minute|hour|day|week|month|year)\b/g, "1 $1"],
  [/\btomorrow\b/g, "1d"],
  [/\bnext week\b/g, "1w"],
  [/\bnext month\b/g, "1mo"],
  [/\bfortnight\b/g, "2w"],
];

/** Lowercased, with "in …", "… from now", "… later", commas and "and" removed. */
function normalizeDurationText(raw: string): string {
  let text = String(raw ?? "").trim().toLowerCase().replace(/,|\band\b|\bfor\b/g, " ");
  text = text.replace(/^in\s+/, "").replace(/\s+(from now|later)$/, "");
  for (const [re, to] of PHRASES) text = text.replace(re, to);
  return text.replace(/\s+/g, " ").trim();
}

/**
 * Friendlier duration parsing for moderation commands: everything
 * `parseDuration` accepts, plus compound, decimal and spelled-out forms such
 * as "1h30m", "1h30", "1.5h", "1d 12h", "90 minutes", "2 days", "an hour",
 * "half an hour", "in 2h", "2h from now", "tomorrow" (1 day) or
 * "1 week, 2 days". Returns whole seconds, or null for anything else (including 0).
 */
export function parseFriendlyDuration(raw: string): number | null {
  const text = normalizeDurationText(raw);
  if (!text || text.length > 64) return null;
  const re = /(\d+(?:\.\d+)?)\s*([a-z]+)?/g;
  let total = 0;
  let consumed = "";
  let lastUnit: number | null = null;
  let match: RegExpExecArray | null;
  while ((match = re.exec(text)) !== null) {
    const value = Number(match[1]);
    let unit: number | undefined;
    if (match[2]) {
      unit = FRIENDLY_UNITS[match[2]];
      if (!unit) return null;
    } else {
      // A bare number only makes sense straight after a unit ("1h30"), never on its own.
      unit = lastUnit !== null ? NEXT_UNIT[lastUnit] : undefined;
      if (!unit) return null;
    }
    total += value * unit;
    lastUnit = unit;
    consumed += match[0];
  }
  // Every non-space character must belong to a number+unit pair.
  if (consumed.replace(/\s+/g, "") !== text.replace(/\s+/g, "")) return null;
  total = Math.round(total);
  if (!Number.isSafeInteger(total) || total <= 0) return null;
  return total;
}

/**
 * Why `raw` isn't a duration, in words that say what to type instead.
 * Use it next to parseFriendlyDuration when that returns null.
 */
export function durationProblem(raw: string, example = "`1h30m`, `2d` or `90m`"): string {
  const shown = String(raw ?? "").trim().replace(/`/g, "'").slice(0, 40);
  if (!shown) return `Type a length such as ${example}.`;
  const text = normalizeDurationText(raw);
  if (/^\d+(\.\d+)?$/.test(text)) return `\`${shown}\` needs a unit. Did you mean \`${text}m\` (minutes) or \`${text}h\` (hours)?`;
  if (/-\s*\d/.test(text)) return `\`${shown}\` is negative. Use a positive length such as ${example}.`;
  const unknown = (text.match(/[a-z]+/g) ?? []).find(w => !FRIENDLY_UNITS[w]);
  if (unknown) return `I couldn't read \`${shown}\`: \`${unknown.slice(0, 20)}\` isn't a unit I know. Use s, m, h, d or w, e.g. ${example}.`;
  if (/^0+(\.0+)?\s*[a-z]*$/.test(text)) return "The length must be more than zero.";
  return `I couldn't read \`${shown}\` as a length. Try ${example}.`;
}

export type WhenResult = { ok: true; seconds: number; absolute: boolean } | { ok: false; error: string };

/** "9am", "9:30pm", "17:30" → minutes after midnight, or null. */
function clockMinutes(text: string): number | null {
  const m = text.match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/);
  if (!m) return null;
  let h = Number(m[1]);
  const min = m[2] ? Number(m[2]) : 0;
  if (min > 59) return null;
  if (m[3]) {
    if (h < 1 || h > 12) return null;
    if (m[3] === "am" && h === 12) h = 0;
    if (m[3] === "pm" && h !== 12) h += 12;
  } else if (!m[2] || h > 23) {
    return null; // a bare "9" is ambiguous; 24h times need minutes ("09:00")
  }
  return h * 60 + min;
}

/**
 * When something should happen, for reminders: a length ("2h", "1d 12h",
 * "in 90 minutes", "tomorrow"), a Discord timestamp pasted from a timestamp
 * tool (<t:1767225600:f>), or a clock time with an explicit UTC offset
 * ("9am UTC", "tomorrow 17:30 UTC", "today 9pm UTC+2"). Thalor doesn't know
 * the member's timezone, so a bare clock time is refused with a hint.
 * Returns seconds from `now`. Pure.
 */
export function parseWhen(raw: string, now = Date.now()): WhenResult {
  const text = String(raw ?? "").trim().toLowerCase();
  if (!text) return { ok: false, error: durationProblem(raw) };

  const ts = text.match(/^<t:(\d{1,13})(?::[a-z])?>$/i) ?? text.match(/^(\d{10})$/);
  if (ts) {
    const seconds = Math.round(Number(ts[1]) - now / 1000);
    if (seconds <= 0) return { ok: false, error: "That timestamp is in the past. Pick a time in the future." };
    return { ok: true, seconds, absolute: true };
  }

  const clock = text.replace(/^(?:on\s+)?/, "").match(/^(today|tomorrow)?\s*(?:at\s+)?([0-9:]+\s*(?:am|pm)?)\s*(utc|gmt|z)?\s*(?:([+-])(\d{1,2})(?::?(\d{2}))?)?$/);
  if (clock && (/[:apm]/.test(clock[2]) || clock[1])) {
    const minutes = clockMinutes(clock[2].trim());
    if (minutes === null) return { ok: false, error: `I couldn't read \`${clock[2].trim()}\` as a time of day. Use \`9am\`, \`9:30pm\` or \`17:30\`.` };
    if (!clock[3] && !clock[4]) {
      return { ok: false, error: "I don't know your timezone, so add UTC (e.g. `tomorrow 9am UTC` or `17:30 UTC+2`), paste a Discord timestamp (`<t:…>`), or use a length like `2h`." };
    }
    const offsetMin = clock[4] ? (clock[4] === "-" ? -1 : 1) * (Number(clock[5]) * 60 + Number(clock[6] ?? 0)) : 0;
    if (Math.abs(offsetMin) > 14 * 60) return { ok: false, error: "UTC offsets go from UTC-12 to UTC+14." };
    const local = new Date(now + offsetMin * 60_000);
    const dayStartUtc = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate());
    let at = dayStartUtc + minutes * 60_000 - offsetMin * 60_000;
    if (clock[1] === "tomorrow") at += 86_400_000;
    else if (at <= now) {
      if (clock[1] === "today") return { ok: false, error: "That time has already passed today. Use `tomorrow …` or a later time." };
      at += 86_400_000; // "9am UTC" after 9am means the next one
    }
    return { ok: true, seconds: Math.round((at - now) / 1000), absolute: true };
  }

  const seconds = parseFriendlyDuration(text);
  if (seconds === null) return { ok: false, error: durationProblem(raw, "`30m`, `2h`, `1d 12h`, `tomorrow 9am UTC`") };
  return { ok: true, seconds, absolute: false };
}

/** Long human label: "1 day 2 hours", "30 minutes", "1 week". Shows at most two units. */
export function formatDurationLong(seconds: number): string {
  const parts: string[] = [];
  let rest = Math.max(0, Math.floor(seconds));
  for (const [name, size] of [["week", 604800], ["day", 86400], ["hour", 3600], ["minute", 60], ["second", 1]] as const) {
    if (rest >= size) {
      const n = Math.floor(rest / size);
      rest -= n * size;
      parts.push(`${n} ${name}${n === 1 ? "" : "s"}`);
    }
    if (parts.length === 2) break;
  }
  return parts.length ? parts.join(" ") : "0 seconds";
}
