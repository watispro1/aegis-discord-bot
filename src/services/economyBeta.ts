/**
 * The economy is in open beta: on by default in every server, free for
 * everyone, and labelled "Beta" wherever members meet it (command
 * descriptions, help, embeds, the dashboard and the features page).
 */
import { supportServerUrl } from "../config/links";

export const ECONOMY_BETA_LABEL = "Beta";
/** Prefix for slash command and subcommand descriptions. */
export const ECONOMY_BETA_PREFIX = "[Beta] ";
/** Discord's limit on a command or subcommand description. */
export const DESCRIPTION_MAX = 100;

/** "[Beta] Claim your daily coins." Throws when the result is too long for Discord, so a bad description fails at startup and in tests. */
export function betaDescription(text: string): string {
  const out = text.startsWith(ECONOMY_BETA_PREFIX) ? text : `${ECONOMY_BETA_PREFIX}${text}`;
  if (out.length > DESCRIPTION_MAX) throw new RangeError(`Economy description is ${out.length} characters (max ${DESCRIPTION_MAX}): ${out}`);
  return out;
}

/** Footer line for economy result embeds. */
export function betaFooterNote(): string {
  return "Economy Beta · report bugs in the support server";
}

/** One-paragraph explanation used by /help, the dashboard and the docs. */
export function betaNotice(): string {
  return `The economy is in open beta: it is free, on by default, and open to every member. Balances may be reset if a bug forces it. Report anything odd in the support server: ${supportServerUrl()}`;
}
