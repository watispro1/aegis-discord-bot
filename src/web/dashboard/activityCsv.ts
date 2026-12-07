/**
 * CSV export of the Activity page (the dashboard change log). Same cell rules
 * as the cases export: every field quoted, formula-looking values prefixed
 * with an apostrophe, CRLF line ends and a byte-order mark for Excel.
 */
import type { AuditEntry } from "./audit";
import { csvCell } from "./casesCsv";
import { auditGroup, auditLabel } from "./views/activity";

/** Most changes one activity export holds (newest first). Bounded to keep memory and the response small. */
export const ACTIVITY_EXPORT_MAX = 2000;

export const ACTIVITY_CSV_COLUMNS = ["when_utc", "user_id", "username", "kind", "action", "what", "target", "details"] as const;

export function activityToCsv(entries: readonly AuditEntry[]): string {
  const lines = [ACTIVITY_CSV_COLUMNS.join(",")];
  for (const e of entries) {
    const when = e.createdAt instanceof Date && !Number.isNaN(e.createdAt.getTime()) ? e.createdAt.toISOString() : "";
    lines.push([when, e.userId, e.username, auditGroup(e.action), e.action, auditLabel(e.action), e.target ?? "", e.summary].map(csvCell).join(","));
  }
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}
