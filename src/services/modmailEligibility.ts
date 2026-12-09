/**
 * Which servers a member who DMs Thalor can open ModMail with.
 *
 * Finding them meant a member lookup in every ModMail server the member was
 * not cached in, on every DM, so one person messaging the bot could cost a
 * REST call per server and a few people at once could run into Discord's rate
 * limits. Now:
 *
 * - members already in the cache are checked first, at no cost;
 * - one lookup makes at most MODMAIL_FETCHES_PER_LOOKUP member fetches;
 * - all lookups together share MODMAIL_FETCH_BUDGET fetches per minute;
 * - a complete answer is remembered per member for ELIGIBILITY_TTL_MS, and
 *   "not a member of that server" for NOT_MEMBER_TTL_MS.
 *
 * An answer cut short by a budget (or a lookup Discord could not answer) is
 * used for this DM but not remembered.
 */
import { SlidingLimiter } from "./modmailLogic";
import { TtlCache } from "../utils/ttlCache";

/** The picker shows at most 25 servers (a Discord select menu's limit). */
export const MODMAIL_MAX_CHOICES = 25;
/** Member fetches one DM may cause. */
export const MODMAIL_FETCHES_PER_LOOKUP = 10;
/** Member fetches all DMs together may cause per minute. */
export const MODMAIL_FETCH_BUDGET = 60;
export const ELIGIBILITY_TTL_MS = 2 * 60_000;
export const NOT_MEMBER_TTL_MS = 10 * 60_000;

export interface EligibilityGuild {
  id: string;
  /** Whether the member is in this server's member cache. */
  cached(userId: string): boolean;
  /**
   * Asks Discord whether the member is in this server (one REST call): true or
   * false, or null when Discord could not say (an error other than Unknown Member).
   */
  fetch(userId: string): Promise<boolean | null>;
}

export interface EligibilityDeps {
  guilds: () => Iterable<EligibilityGuild>;
  /** ModMail is set up in the server and the member is not blocked there. */
  accepts: (guildId: string, userId: string) => Promise<boolean>;
  now?: () => number;
}

export interface EligibilityResult {
  guildIds: string[];
  /** False when a fetch budget stopped the search early. */
  complete: boolean;
}

export class ModmailEligibility {
  private readonly answers: TtlCache<string[]>;
  private readonly notMember: TtlCache<true>;
  private readonly budget: SlidingLimiter;
  private readonly now: () => number;
  private readonly perLookup: number;

  constructor(
    private readonly deps: EligibilityDeps,
    opts: { perLookup?: number; perMinute?: number } = {},
  ) {
    this.now = deps.now ?? Date.now;
    this.answers = new TtlCache<string[]>(ELIGIBILITY_TTL_MS, 5_000, this.now);
    this.notMember = new TtlCache<true>(NOT_MEMBER_TTL_MS, 50_000, this.now);
    this.budget = new SlidingLimiter(opts.perMinute ?? MODMAIL_FETCH_BUDGET, 60_000, 1);
    this.perLookup = opts.perLookup ?? MODMAIL_FETCHES_PER_LOOKUP;
  }

  /** Forget a member's answer (e.g. after they open a ticket or join a server). */
  forget(userId: string): void {
    this.answers.delete(userId);
  }

  async find(userId: string): Promise<EligibilityResult> {
    const remembered = this.answers.get(userId);
    if (remembered) return { guildIds: [...remembered], complete: true };

    const found: string[] = [];
    const uncached: EligibilityGuild[] = [];
    for (const guild of this.deps.guilds()) {
      if (found.length >= MODMAIL_MAX_CHOICES) break;
      if (!(await this.deps.accepts(guild.id, userId))) continue;
      if (guild.cached(userId)) found.push(guild.id);
      else if (!this.notMember.get(`${guild.id}:${userId}`)) uncached.push(guild);
    }

    let complete = true;
    let fetches = 0;
    for (const guild of uncached) {
      if (found.length >= MODMAIL_MAX_CHOICES) break;
      if (fetches >= this.perLookup || !this.budget.take("all", this.now())) {
        complete = false;
        break;
      }
      fetches++;
      const member = await guild.fetch(userId).catch(() => null);
      if (member === true) found.push(guild.id);
      else if (member === false) this.notMember.set(`${guild.id}:${userId}`, true);
      else complete = false;
    }

    if (complete) this.answers.set(userId, [...found]);
    return { guildIds: found, complete };
  }
}
