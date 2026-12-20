/**
 * Data behind the Mod team page (/:guildId/modteam): what each moderator did
 * in a time range, split by action type (warn, timeout, kick, ban, …). Reads
 * moderation cases and warnings; one interface with an in-memory version for
 * tests and previews and a Mongo version for production (two grouped
 * aggregations on indexed fields, so it stays cheap on a small host).
 */
import { ModerationCaseModel, WarningModel } from "../../database/mongo";

/** Ranges the page offers, in days. */
export const MOD_TEAM_RANGES = [7, 30, 90] as const;
/** Most moderators listed; a busy server's long tail is summed into the totals only. */
export const MOD_TEAM_MAX_ROWS = 50;

export interface ModTeamRow {
  moderatorId: string;
  total: number;
  /** Actions by type ("warn", "timeout", "kick", "ban", …). */
  byType: Record<string, number>;
  /** Their most recent action in the range. */
  last: Date | null;
}

export interface ModTeamStats {
  days: number;
  rows: ModTeamRow[];
  /** Every action type seen, most used first. */
  types: string[];
  /** All actions in the range, every moderator included. */
  total: number;
  /** Moderators who acted in the range (may exceed rows.length). */
  moderators: number;
}

export interface ModTeamDashboard {
  stats(guildId: string, days: number, now?: number): Promise<ModTeamStats>;
}

/** One grouped count: a moderator, an action type, how many and the latest. */
export interface ModTeamGroup {
  moderatorId: string;
  action: string;
  n: number;
  last: Date | null;
}

/** Folds grouped counts into the page's rows (busiest first) and totals. */
export function buildModTeamStats(groups: readonly ModTeamGroup[], days: number): ModTeamStats {
  const byMod = new Map<string, ModTeamRow>();
  const typeTotals = new Map<string, number>();
  let total = 0;
  for (const g of groups) {
    if (!g.moderatorId || !(g.n > 0)) continue;
    const row = byMod.get(g.moderatorId) ?? {
      moderatorId: g.moderatorId,
      total: 0,
      byType: {},
      last: null,
    };
    row.byType[g.action] = (row.byType[g.action] ?? 0) + g.n;
    row.total += g.n;
    if (g.last && (!row.last || g.last.getTime() > row.last.getTime())) row.last = g.last;
    byMod.set(g.moderatorId, row);
    typeTotals.set(g.action, (typeTotals.get(g.action) ?? 0) + g.n);
    total += g.n;
  }
  const rows = [...byMod.values()].sort(
    (a, b) => b.total - a.total || (b.last?.getTime() ?? 0) - (a.last?.getTime() ?? 0),
  );
  const types = [...typeTotals.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([t]) => t);
  return { days, rows: rows.slice(0, MOD_TEAM_MAX_ROWS), types, total, moderators: rows.length };
}

/** A range the page offers, else 30. */
export function modTeamDays(raw: unknown): number {
  const n = Number(typeof raw === "string" ? raw : 30);
  return (MOD_TEAM_RANGES as readonly number[]).includes(n) ? n : 30;
}

/** One recorded action, for the in-memory version. */
export interface ModTeamAction {
  guildId: string;
  moderatorId: string;
  action: string;
  createdAt: Date;
  revoked?: boolean;
}

/** In-memory version (tests and local previews). Revoked records are left out, as everywhere else. */
export function memoryModTeam(
  actions: ModTeamAction[] = [],
): ModTeamDashboard & { actions: ModTeamAction[] } {
  return {
    actions,
    async stats(guildId, days, now = Date.now()) {
      const since = now - days * 86_400_000;
      const groups = new Map<string, ModTeamGroup>();
      for (const a of actions) {
        if (a.guildId !== guildId || a.revoked || a.createdAt.getTime() < since) continue;
        const key = `${a.moderatorId}\u0000${a.action}`;
        const g = groups.get(key) ?? {
          moderatorId: a.moderatorId,
          action: a.action,
          n: 0,
          last: null,
        };
        g.n += 1;
        if (!g.last || a.createdAt.getTime() > g.last.getTime()) g.last = a.createdAt;
        groups.set(key, g);
      }
      return buildModTeamStats([...groups.values()], days);
    },
  };
}

type Aggregatable = {
  aggregate: (pipeline: object[]) => { exec?: () => Promise<unknown[]> } | Promise<unknown[]>;
};
interface GroupRow {
  _id: { m?: unknown; a?: unknown } | null;
  n?: unknown;
  last?: unknown;
}

const asGroups = (rows: unknown[], action?: string): ModTeamGroup[] =>
  (rows as GroupRow[]).map((r) => ({
    moderatorId: String(r._id?.m ?? ""),
    action: action ?? String(r._id?.a ?? "other"),
    n: Number(r.n) || 0,
    last: r.last instanceof Date ? r.last : r.last ? new Date(String(r.last)) : null,
  }));

async function run(model: Aggregatable, pipeline: object[]): Promise<unknown[]> {
  const out = model.aggregate(pipeline) as { exec?: () => Promise<unknown[]> } & Promise<unknown[]>;
  return typeof out.exec === "function" ? out.exec() : out;
}

/**
 * Mongo version: cases grouped by moderator and action, warnings grouped by
 * moderator (counted as "warn"). Both use the { guildId, moderatorId,
 * createdAt } indexes; revoked records are left out.
 */
export function mongoModTeam(
  models: { cases: Aggregatable; warnings: Aggregatable } = {
    cases: ModerationCaseModel as unknown as Aggregatable,
    warnings: WarningModel as unknown as Aggregatable,
  },
): ModTeamDashboard {
  return {
    async stats(guildId, days, now = Date.now()) {
      const match = {
        $match: {
          guildId,
          createdAt: { $gte: new Date(now - days * 86_400_000) },
          revoked: { $ne: true },
        },
      };
      const [cases, warns] = await Promise.all([
        run(models.cases, [
          match,
          {
            $group: {
              _id: { m: "$moderatorId", a: "$action" },
              n: { $sum: 1 },
              last: { $max: "$createdAt" },
            },
          },
          { $limit: 2000 },
        ]),
        run(models.warnings, [
          match,
          { $group: { _id: { m: "$moderatorId" }, n: { $sum: 1 }, last: { $max: "$createdAt" } } },
          { $limit: 500 },
        ]),
      ]);
      return buildModTeamStats([...asGroups(cases), ...asGroups(warns, "warn")], days);
    },
  };
}
