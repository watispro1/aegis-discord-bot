/**
 * AEGIS_DB_ENABLED: whether the bot runs the AegisDB mirror at all.
 *
 * Off by default (since 4.2.0; production already ran with it false). Set it
 * to "true" (also accepted: 1, on, yes; any case) to run the mirror. Unset,
 * empty or an off value (false, 0, off, no) skips AegisDB entirely: no
 * in-process engine (its heap copy of cases, warnings and config snapshots,
 * its WAL and snapshots on disk), no mirror writes, no health probe, and no
 * external AegisDB over AEGIS_BACKEND_URL either. MongoDB is authoritative,
 * so nothing the bot or the dashboard reads is lost; the status page simply
 * stops listing the AegisDB component.
 *
 * Read on every call (not cached at import) so tests and the env validator
 * can pass their own environment.
 */
type Env = Record<string, string | undefined>;

const OFF = new Set(["false", "0", "off", "no"]);
const ON = new Set(["true", "1", "on", "yes"]);

export function aegisDbEnabled(env: Env = process.env): boolean {
  const v = (env.AEGIS_DB_ENABLED ?? "").trim().toLowerCase();
  return ON.has(v);
}

/** Validation for a set AEGIS_DB_ENABLED: null when fine, else the problem. */
export function aegisDbEnabledProblem(value: string): string | null {
  const v = value.trim().toLowerCase();
  return ON.has(v) || OFF.has(v) ? null : `must be true or false (also accepted: 1/0, on/off, yes/no), got "${value.trim()}"`;
}
