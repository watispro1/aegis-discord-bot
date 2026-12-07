/**
 * Small, pure text helpers so every command counts, names and links things
 * the same way: "1 warning" / "3 warnings" (never "warning(s)"), numbers
 * with thousands separators, a user shown with a copyable ID, and links to
 * the troubleshooting page's sections. Unit-tested.
 */
import { siteUrl } from "../config/links";

/** "1,234" in a fixed locale, so output doesn't depend on the host's settings. */
export function formatNumber(n: number): string {
  if (!Number.isFinite(n)) return String(n);
  return n.toLocaleString("en-US");
}

/**
 * "1 warning", "3 warnings", "1,200 messages". Irregular plurals can be given:
 * plural(2, "entry", "entries"). Words ending in a consonant + "y" and in
 * s/x/ch/sh are handled without help.
 */
export function plural(n: number, singular: string, pluralForm?: string): string {
  return `${formatNumber(n)} ${pluralWord(n, singular, pluralForm)}`;
}

/** Just the word: pluralWord(1, "case") → "case", pluralWord(2, "case") → "cases". */
export function pluralWord(n: number, singular: string, pluralForm?: string): string {
  if (n === 1 || n === -1) return singular;
  if (pluralForm) return pluralForm;
  if (/[^aeiou]y$/i.test(singular)) return `${singular.slice(0, -1)}ies`;
  if (/(s|x|z|ch|sh)$/i.test(singular)) return `${singular}es`;
  return `${singular}s`;
}

/** A user as staff want to see it in logs and results: "name (<@id>) · `id`". The ID is copyable on mobile. */
export function userWithId(user: { id: string; tag?: string | null; username?: string | null } | null | undefined, fallbackId?: string | null): string {
  const id = user?.id ?? fallbackId ?? "";
  if (!id) return "Unknown";
  const name = user?.tag ?? user?.username ?? null;
  return name ? `${escapeInline(name)} (<@${id}>) · \`${id}\`` : `<@${id}> · \`${id}\``;
}

/** Strip the characters that would break out of bold/italic/code formatting in a short name. */
export function escapeInline(text: string): string {
  return String(text ?? "").replace(/([*_`~|\\])/g, "\\$1");
}

/** Sections of the website's troubleshooting page that bot messages link to. */
export const TROUBLESHOOTING_ANCHORS = {
  hierarchy: "cat-hierarchy",
  commands: "cat-commands",
  automod: "cat-automod",
  tickets: "cat-tickets",
  automation: "cat-automation",
  logging: "cat-logging",
  premium: "cat-premium",
  hosting: "cat-hosting",
} as const;

export type TroubleshootingTopic = keyof typeof TROUBLESHOOTING_ANCHORS;

/** https://…/troubleshooting#cat-hierarchy */
export function troubleshootingUrl(topic?: TroubleshootingTopic): string {
  const base = siteUrl("/troubleshooting");
  return topic ? `${base}#${TROUBLESHOOTING_ANCHORS[topic]}` : base;
}

/** Unix seconds for a Discord timestamp tag. */
export function unixSeconds(at: Date | number): number {
  return Math.floor((typeof at === "number" ? at : at.getTime()) / 1000);
}

/** "<t:…:f> (<t:…:R>)": an absolute time in the reader's own timezone, plus how far away it is. */
export function whenText(at: Date | number): string {
  const s = unixSeconds(at);
  return `<t:${s}:f> (<t:${s}:R>)`;
}
