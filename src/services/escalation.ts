import { plural } from "../utils/format";
import { auditReason } from "../utils/safeText";
import { Client, GuildMember } from "discord.js";
import { getGuildConfig, type GuildConfig } from "./configuration";
import { getTotalWarningCount, oldestActiveWarningAt } from "./warnings";
import { createModerationCase } from "./moderationCases";
import { ModerationCaseModel } from "../database/mongo";
import { sendGuildLog } from "./logging";
import { logger } from "../utils/logger";

type EscalationThreshold = GuildConfig["escalation"]["thresholds"][number];

/**
 * The threshold set at exactly `totalWarnings` warnings, if any. Escalation
 * itself uses pickEscalationThreshold (at or below, not yet applied); this
 * exact lookup stays for callers that describe a single step.
 */
export function findEscalationThreshold(
  thresholds: readonly EscalationThreshold[],
  totalWarnings: number,
): EscalationThreshold | undefined {
  return thresholds
    .filter(t => t.atWarnings === totalWarnings)
    .sort((a, b) => b.atWarnings - a.atWarnings)[0];
}

/**
 * Pick the threshold to apply now: the highest one at or below
 * `totalWarnings` that sits above every threshold already applied for the
 * warnings that still count. A member who jumps past a threshold (bulk
 * warnings, a threshold added later) still gets it, a lower step is never
 * applied after a higher one, and nothing is applied twice.
 */
export function pickEscalationThreshold(
  thresholds: readonly EscalationThreshold[],
  totalWarnings: number,
  highestApplied = 0,
): EscalationThreshold | undefined {
  return thresholds
    .filter(t => t.atWarnings <= totalWarnings && t.atWarnings > highestApplied)
    .sort((a, b) => b.atWarnings - a.atWarnings)[0];
}

const APPLIED_MARK = /^Auto-escalation at (\d+) warnings/;

/** The highest threshold recorded in these auto-escalation case details, or 0. Pure. */
export function highestAppliedThreshold(details: ReadonlyArray<string | null | undefined>): number {
  let best = 0;
  for (const d of details) {
    const n = Number(APPLIED_MARK.exec(d ?? "")?.[1] ?? 0);
    if (n > best) best = n;
  }
  return best;
}

/**
 * Highest threshold already applied to this member since their oldest warning
 * that still counts. Escalations from warnings that have since expired, been
 * revoked or been cleared do not count, so the ladder starts again.
 */
async function appliedSince(guildId: string, userId: string, since: Date | null): Promise<number> {
  const firstWarning = await oldestActiveWarningAt(guildId, userId, since);
  if (!firstWarning) return 0;
  const cases = await ModerationCaseModel.find({ guildId, userId, details: APPLIED_MARK, createdAt: { $gte: firstWarning } })
    .select("details")
    .lean();
  return highestAppliedThreshold(cases.map(c => c.details));
}

/**
 * Earliest creation time a warning may have and still count toward
 * escalation, or null when warnings never expire.
 */
export function warningExpiryCutoff(warnExpiryDays: number | null | undefined, nowMs: number = Date.now()): Date | null {
  if (!warnExpiryDays || warnExpiryDays < 1) return null;
  return new Date(nowMs - warnExpiryDays * 86_400_000);
}

/**
 * After a warning is issued, check if any escalation thresholds are hit and
 * automatically apply the configured action (timeout / kick / ban).
 */
export async function checkEscalation(
  client: Client,
  guildId: string,
  userId: string,
  moderatorId: string,
): Promise<{ triggered: boolean; action?: string; atWarnings?: number }> {
  try {
    const config = await getGuildConfig(guildId);
    if (!config.escalation.enabled || config.escalation.thresholds.length === 0) {
      return { triggered: false };
    }

    // Only active warnings count: revoked ones never do, expired ones not once an expiry is set.
    const cutoff = warningExpiryCutoff(config.escalation.warnExpiryDays);
    const totalWarnings = await getTotalWarningCount(guildId, userId, cutoff);
    const applied = await appliedSince(guildId, userId, cutoff);
    const threshold = pickEscalationThreshold(config.escalation.thresholds, totalWarnings, applied);

    if (!threshold) return { triggered: false };

    const guild = client.guilds.cache.get(guildId);
    if (!guild) return { triggered: false };

    let member: GuildMember | null = null;
    try {
      member = await guild.members.fetch(userId);
    } catch {
      // User may have left the guild
    }

    // A timeout or kick needs the member in the server; reporting it as applied
    // when they already left told moderators something that never happened.
    if (!member && threshold.action !== "ban") return { triggered: false };
    // Check Thalor can act before claiming it did (role above Thalor, the owner, an admin).
    const blocked = threshold.action === "timeout" ? !member?.moderatable
      : threshold.action === "kick" ? !member?.kickable
        : member ? !member.bannable : false;
    if (blocked) {
      logger.warn(`Escalation ${threshold.action} at ${threshold.atWarnings} skipped for ${userId} in ${guildId}: Thalor can't act on this member.`);
      return { triggered: false };
    }

    const expiryNote = config.escalation.warnExpiryDays ? ` in the last ${plural(config.escalation.warnExpiryDays, "day")}` : "";
    const reason = `Automated escalation: reached ${plural(totalWarnings, "active warning")}${expiryNote}.`;
    // The threshold leads the details: appliedSince() reads it back to avoid applying it twice.
    const mark = `Auto-escalation at ${threshold.atWarnings} warnings${totalWarnings !== threshold.atWarnings ? ` (member had ${totalWarnings})` : ""}`;

    if (threshold.action === "timeout" && member) {
      const durationMs = (threshold.durationMinutes ?? 60) * 60 * 1000;
      await member.timeout(durationMs, auditReason(reason));
      await createModerationCase({ guildId, userId, moderatorId, action: "timeout", reason, details: `${mark}. Duration: ${threshold.durationMinutes ?? 60}m` });
      await sendGuildLog(client, guildId, {
        title: "⚡ Auto-Escalation: Timeout",
        color: 0xFFA500,
        description: `**User:** <@${userId}>\n**Reason:** ${reason}\n**Duration:** ${threshold.durationMinutes ?? 60} minutes\n**Triggered at:** ${totalWarnings} warnings`,
      }, "modActions");
    } else if (threshold.action === "kick" && member) {
      await member.kick(auditReason(reason));
      await createModerationCase({ guildId, userId, moderatorId, action: "kick", reason, details: mark });
      await sendGuildLog(client, guildId, {
        title: "⚡ Auto-Escalation: Kick",
        color: 0xFF6B00,
        description: `**User:** <@${userId}>\n**Reason:** ${reason}\n**Triggered at:** ${totalWarnings} warnings`,
      }, "modActions");
    } else if (threshold.action === "ban") {
      await guild.bans.create(userId, { reason: auditReason(reason) });
      await createModerationCase({ guildId, userId, moderatorId, action: "ban", reason, details: mark });
      await sendGuildLog(client, guildId, {
        title: "⚡ Auto-Escalation: Ban",
        color: 0xFF0000,
        description: `**User:** <@${userId}>\n**Reason:** ${reason}\n**Triggered at:** ${totalWarnings} warnings`,
      }, "modActions");
    }

    logger.info(`Escalation triggered for user ${userId} in guild ${guildId}: ${threshold.action} at ${totalWarnings} warnings`);
    return { triggered: true, action: threshold.action, atWarnings: totalWarnings };
  } catch (err) {
    logger.error(`Escalation check failed for user ${userId} in guild ${guildId}:`, err);
    return { triggered: false };
  }
}
