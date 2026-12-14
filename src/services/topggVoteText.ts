/** What /vote and the thank-you DM say. Pure text, no Discord or Mongo. */
import {
  STREAK_MAX_PERCENT,
  STREAK_STEP_PERCENT,
  VOTE_COOLDOWN_MS,
  activeStreak,
  streakDeadline,
} from "./topggStreaks";
import { nextVoteAt, perkAmount, type VotePerkConfig, type VoteRecord } from "./topggVotes";
import type { ClaimAvailability } from "./topggClaim";

const ts = (ms: number, style = "R") => "<t:" + Math.floor(ms / 1000) + ":" + style + ">";
const n = (v: number) => v.toLocaleString("en-US");

/** Thank-you DM after a vote: the bonus and how to claim it, the streak, and the next vote. */
export function thanksMessage(
  vote: Pick<VoteRecord, "perkAmount" | "streak">,
  reminderOn: boolean,
  now: number,
): string {
  const lines = ["💜 Thanks for voting for Thalor on top.gg! It helps more servers find the bot."];
  if (vote.perkAmount > 0)
    lines.push(
      "🪙 You earned a **" +
        n(vote.perkAmount) +
        " coin** bonus. Run `/vote` in a server with the economy on and press **Claim here** to add it to your wallet there.",
    );
  if (vote.streak > 1)
    lines.push(
      "🔥 Vote streak: **" +
        n(vote.streak) +
        "** in a row" +
        (vote.perkAmount > 0 ? " (streak bonus included)" : "") +
        ". Vote again within a day of " +
        ts(now + VOTE_COOLDOWN_MS, "t") +
        " to keep it going.",
    );
  lines.push("🗳️ You can vote again " + ts(now + VOTE_COOLDOWN_MS) + ".");
  if (!reminderOn) lines.push("-# Want a DM when you can vote again? Run `/vote reminder:on`.");
  return lines.join("\n");
}

/** The streak line for /vote, or null when there is nothing to say. */
export function streakLine(record: VoteRecord | null, now: number): string | null {
  if (!record) return null;
  const streak = activeStreak(record, now);
  const best = record.bestStreak > 1 ? " · best " + n(record.bestStreak) : "";
  if (streak > 0)
    return (
      "🔥 Vote streak: **" +
      n(streak) +
      "**" +
      best +
      ". Keep it by voting before " +
      ts(streakDeadline(record)) +
      "."
    );
  if (record.streak > 1) return "🔥 Your vote streak ended" + best + ". Vote to start a new one.";
  return null;
}

/** The lines /vote shows above its buttons. */
export function voteStatusLines(
  record: VoteRecord | null,
  perk: VotePerkConfig,
  availability: ClaimAvailability,
  reminderOn: boolean,
  now: number,
): string[] {
  const lines: string[] = [];
  const next = nextVoteAt(record, now);
  lines.push(next ? "⏳ You can vote again " + ts(next) + "." : "✅ You can vote now.");
  if (record)
    lines.push(
      "🗳️ Last vote " +
        ts(record.lastVoteAt.getTime()) +
        " · " +
        n(record.votes) +
        " vote" +
        (record.votes === 1 ? "" : "s") +
        " so far.",
    );
  const streak = streakLine(record, now);
  if (streak) lines.push(streak);
  lines.push(
    reminderOn
      ? "🔔 Vote reminders: on. Turn off with `/vote reminder:off`."
      : "🔕 Vote reminders: off. Get a DM when you can vote again with `/vote reminder:on`.",
  );
  if (perk.coins <= 0) return lines;
  const weekend =
    perk.weekendMultiplier > 1 ? " (" + n(perkAmount(perk, true)) + " on top.gg weekends)" : "";
  lines.push(
    "🎁 Voter perk: **" +
      n(perk.coins) +
      " coins**" +
      weekend +
      " per vote, +" +
      STREAK_STEP_PERCENT +
      "% for each vote in a row (up to +" +
      STREAK_MAX_PERCENT +
      "%). Claim it in one server with the economy on.",
  );
  const amount = record && record.perkPending ? n(record.perkAmount) : "";
  if (availability === "claimable")
    lines.push(
      "🪙 You have an unclaimed **" +
        amount +
        " coin** bonus. Press **Claim here** to add it to your wallet in this server.",
    );
  else if (availability === "not_here")
    lines.push(
      "🪙 You have an unclaimed **" +
        amount +
        " coin** bonus. Run `/vote` in a server with the economy on to claim it.",
    );
  else if (availability === "economy_off")
    lines.push(
      "🪙 You have an unclaimed bonus, but the economy is off in this server. Claim it in another server.",
    );
  else if (availability === "bonus_off")
    lines.push(
      "🪙 You have an unclaimed bonus, but this server turned off vote bonuses. Claim it in another server.",
    );
  else if (record && !record.perkPending && record.perkGuildId)
    lines.push("🪙 Bonus for your last vote: claimed.");
  return lines;
}
