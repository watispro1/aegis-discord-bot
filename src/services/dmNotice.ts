/** What a moderation result says about the notice DM to the member. */
export type DmOutcome = "sent" | "silent" | "failed";

export function dmOutcome(silent: boolean, delivered: boolean): DmOutcome {
  if (silent) return "silent";
  return delivered ? "sent" : "failed";
}

/** Field value for the "DM Sent" line on result embeds. */
export function dmSentLabel(outcome: DmOutcome): string {
  if (outcome === "sent") return "✅ Yes";
  if (outcome === "silent") return "❌ No (silent)";
  return "⚠️ No (DMs closed or blocked)";
}

/** Plain text for mod-log descriptions. */
export function dmSentText(outcome: DmOutcome): string {
  if (outcome === "sent") return "Yes";
  if (outcome === "silent") return "No (silent)";
  return "No (DMs closed or blocked)";
}

/**
 * Run a moderation action that was announced by DM first (so the DM can still
 * reach the member). If the action fails, the DM is deleted, so nobody is told
 * they were kicked or banned when they weren't. The error is rethrown.
 */
export async function actAfterNotice<T>(notice: { delete(): Promise<unknown> } | null, action: () => Promise<T>): Promise<T> {
  try {
    return await action();
  } catch (err) {
    await notice?.delete().catch(() => null);
    throw err;
  }
}
