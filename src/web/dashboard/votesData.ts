/**
 * Data behind the Votes page (/:guildId/votes): top.gg vote bonuses claimed
 * in this server (the economy's "vote" transactions), a per-day series, and a
 * streak leaderboard read from the voters' vote records. Built from the
 * economy service and the vote store, so the same code runs on the in-memory
 * stores in tests and on Mongo in production. Reads are bounded: one indexed
 * transaction query and at most VOTES_MAX_VOTERS vote-record lookups.
 */
import type { EconomyService } from "../../services/economyService";
import type { VoteRecord, VoteStore } from "../../services/topggVotes";
import { activeStreak } from "../../services/topggStreaks";
import { dayKeys } from "./moduleData";

/** Days of claims the page summarises. */
export const VOTES_DAYS = 30;
/** Most claims read for the summary (a very busy server's oldest claims drop out of the counts, not the leaderboard). */
export const VOTES_MAX_CLAIMS = 3000;
/** Most voters whose vote records are read for the leaderboard (the most recent claimers). */
export const VOTES_MAX_VOTERS = 40;
/** Rows on the streak leaderboard. */
export const VOTES_LEADERBOARD_ROWS = 15;

export interface VoterRow {
  userId: string;
  /** Votes in a row right now (0 once the streak lapsed). */
  streak: number;
  bestStreak: number;
  /** Every top.gg vote they have cast for Thalor. */
  votes: number;
  lastVoteAt: Date | null;
  /** Bonuses claimed in this server in the range. */
  claims: number;
  /** Coins those claims paid. */
  coins: number;
}

export interface VotesOverview {
  days: string[];
  /** Claims per day, aligned with days. */
  perDay: number[];
  claims: number;
  coins: number;
  voters: number;
  /** Voters whose streak is still alive. */
  activeStreaks: number;
  leaderboard: VoterRow[];
  /** Whether members can claim the bonus here (the economy's voteBonusEnabled). */
  bonusEnabled: boolean;
  economyEnabled: boolean;
  currencyName: string;
  /** True when the claim list hit VOTES_MAX_CLAIMS, so the counts are a floor. */
  truncated: boolean;
}

export interface VotesDashboard {
  overview(guildId: string, now?: number): Promise<VotesOverview>;
  /** Turns the server's vote bonus on or off. */
  setBonus(guildId: string, enabled: boolean): Promise<void>;
}

/** Sort for the streak leaderboard: live streak, then best streak, then total votes, then most recent vote. */
export function compareVoters(a: VoterRow, b: VoterRow): number {
  return (
    b.streak - a.streak ||
    b.bestStreak - a.bestStreak ||
    b.votes - a.votes ||
    (b.lastVoteAt?.getTime() ?? 0) - (a.lastVoteAt?.getTime() ?? 0)
  );
}

export function votesDashboard(
  economy: EconomyService,
  votes: Pick<VoteStore, "get">,
): VotesDashboard {
  return {
    async overview(guildId, now = Date.now()) {
      const keys = dayKeys(now, VOTES_DAYS);
      const since = new Date(`${keys[0]}T00:00:00Z`);
      const [config, claims] = await Promise.all([
        economy.config(guildId),
        economy.transactionsOfType(guildId, ["vote"], since, VOTES_MAX_CLAIMS),
      ]);
      const perDayMap = new Map<string, number>();
      const byUser = new Map<string, { claims: number; coins: number; last: number }>();
      let coins = 0;
      for (const t of claims) {
        const day = t.createdAt.toISOString().slice(0, 10);
        perDayMap.set(day, (perDayMap.get(day) ?? 0) + 1);
        coins += Math.max(0, t.amount);
        const u = byUser.get(t.userId) ?? { claims: 0, coins: 0, last: 0 };
        u.claims += 1;
        u.coins += Math.max(0, t.amount);
        u.last = Math.max(u.last, t.createdAt.getTime());
        byUser.set(t.userId, u);
      }
      // Vote records for the most recent claimers only: one small lookup each.
      const recent = [...byUser.entries()]
        .sort((a, b) => b[1].last - a[1].last)
        .slice(0, VOTES_MAX_VOTERS);
      const records = await Promise.all(
        recent.map(([id]) => votes.get(id).catch((): VoteRecord | null => null)),
      );
      const rows: VoterRow[] = recent.map(([userId, u], i) => {
        const r = records[i];
        return {
          userId,
          streak: activeStreak(r, now),
          bestStreak: r?.bestStreak ?? 0,
          votes: r?.votes ?? 0,
          lastVoteAt: r?.lastVoteAt ?? null,
          claims: u.claims,
          coins: u.coins,
        };
      });
      return {
        days: keys,
        perDay: keys.map((k) => perDayMap.get(k) ?? 0),
        claims: claims.length,
        coins,
        voters: byUser.size,
        activeStreaks: rows.filter((r) => r.streak > 0).length,
        leaderboard: rows.sort(compareVoters).slice(0, VOTES_LEADERBOARD_ROWS),
        bonusEnabled: config.voteBonusEnabled !== false,
        economyEnabled: config.enabled === true,
        currencyName: config.currencyName || "coins",
        truncated: claims.length >= VOTES_MAX_CLAIMS,
      };
    },
    async setBonus(guildId, enabled) {
      const result = await economy.updateConfig(guildId, { voteBonusEnabled: enabled });
      if (!result.ok) throw new Error("vote bonus switch was refused");
    },
  };
}
