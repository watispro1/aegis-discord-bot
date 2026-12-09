/**
 * Nickname cleanup (dehoist): the pure rules, unit-tested in
 * tests/newFeatures.test.ts.
 *
 * Discord sorts the member list by name, so a name starting with "!" or an
 * invisible character jumps to the top. Dehoisting strips those leading
 * characters and nothing else: names that start with a letter, a digit or an
 * emoji are left alone, and so is everything after the first ordinary
 * character.
 */

export const DEFAULT_FALLBACK_NAME = "Member";
export const DEHOIST_REASON = "Thalor nickname cleanup (dehoist)";

/** ASCII punctuation that sorts above letters and digits in the member list. */
const HOIST_PUNCTUATION = "!\"#$%&'()*+,-./:;<=>?@[\\]^_`{|}~";
/**
 * Blank or invisible characters people use to look empty or float up: spaces,
 * zero-width characters, the Hangul fillers and the braille blank. Listed as
 * code point ranges (some are combining marks, which a regex class mangles).
 */
const INVISIBLE_RANGES: readonly [number, number][] = [
  [0x09, 0x0d],
  [0x20, 0x20],
  [0xa0, 0xa0],
  [0xad, 0xad],
  [0x34f, 0x34f],
  [0x61c, 0x61c],
  [0x115f, 0x1160],
  [0x17b4, 0x17b5],
  [0x180e, 0x180e],
  [0x2000, 0x200f],
  [0x2028, 0x202f],
  [0x205f, 0x206f],
  [0x2800, 0x2800],
  [0x3000, 0x3000],
  [0x3164, 0x3164],
  [0xfe0f, 0xfe0f],
  [0xfeff, 0xfeff],
  [0xffa0, 0xffa0],
];

function isHoistChar(ch: string): boolean {
  if (HOIST_PUNCTUATION.includes(ch)) return true;
  const cp = ch.codePointAt(0) ?? 0;
  return INVISIBLE_RANGES.some(([lo, hi]) => cp >= lo && cp <= hi);
}

/** True when the name's first character would float it up the member list. */
export function isHoisted(name: string | null | undefined): boolean {
  if (!name) return false;
  const first = [...name][0];
  return first !== undefined && isHoistChar(first);
}

/**
 * The name with its hoisting prefix removed, cut to Discord's 32 characters.
 * Falls back to `fallback` when nothing ordinary is left (a name of only "!!!").
 */
export function dehoistName(name: string, fallback = DEFAULT_FALLBACK_NAME): string {
  const chars = [...name];
  let i = 0;
  while (i < chars.length && isHoistChar(chars[i])) i++;
  const cleaned = chars.slice(i).join("").trim();
  const result = cleaned || cleanFallback(fallback);
  return [...result].slice(0, 32).join("");
}

/** A fallback name staff typed, made safe: never itself hoisted, never empty, at most 32 characters. */
export function cleanFallback(raw: string | null | undefined): string {
  const chars = [...(raw ?? "")];
  let i = 0;
  while (i < chars.length && isHoistChar(chars[i])) i++;
  const out = chars.slice(i).join("").trim();
  return out ? [...out].slice(0, 32).join("") : DEFAULT_FALLBACK_NAME;
}

export interface DehoistTarget {
  isBot: boolean;
  isOwner: boolean;
  /** Members with Manage Nicknames (staff) choose their own names. */
  canManageNicknames: boolean;
  /** Thalor can change this member's nickname (role hierarchy). */
  manageable: boolean;
  /** The name shown in the member list: nickname, else display name, else username. */
  displayName: string;
}

export type DehoistPlan = { change: false; why: string } | { change: true; nickname: string };

/** What to do for one member. */
export function planDehoist(target: DehoistTarget, fallback = DEFAULT_FALLBACK_NAME): DehoistPlan {
  if (target.isBot) return { change: false, why: "bots are left alone" };
  if (target.isOwner) return { change: false, why: "the server owner's name can't be changed" };
  if (target.canManageNicknames)
    return { change: false, why: "staff with Manage Nicknames are exempt" };
  if (!isHoisted(target.displayName)) return { change: false, why: "the name isn't hoisted" };
  if (!target.manageable)
    return { change: false, why: "Thalor's highest role is not above this member's" };
  const nickname = dehoistName(target.displayName, fallback);
  if (nickname === target.displayName) return { change: false, why: "nothing to change" };
  return { change: true, nickname };
}
