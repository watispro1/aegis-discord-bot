"use strict";
/**
 * Incident Mode: the pure rules. No Discord or database access here, so every
 * decision (which channels change, what restoring means, whether a join is
 * gated, when a join burst starts an incident) is unit-tested directly.
 * The Discord side is incidentDiscord.ts; the orchestration is incidentService.ts.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.JoinBurstTracker = exports.DEFAULT_INCIDENT_CONFIG = exports.DEFAULT_INCIDENT_OPTIONS = exports.AUTO_TRIGGER_COOLDOWN_MS = exports.MAX_GATE_TIMEOUT_MINUTES = exports.MAX_SLOWMODE_SECONDS = exports.INCIDENT_TIMELINE_MAX = exports.INCIDENT_MAX_CHANNELS = exports.INCIDENT_DEFAULT_MINUTES = exports.INCIDENT_MAX_MINUTES = void 0;
exports.normalizeIncidentOptions = normalizeIncidentOptions;
exports.normalizeIncidentConfig = normalizeIncidentConfig;
exports.planIncidentChanges = planIncidentChanges;
exports.planRestore = planRestore;
exports.joinGateDecision = joinGateDecision;
exports.formatMinutes = formatMinutes;
exports.summarizeIncident = summarizeIncident;
exports.parseIncidentDuration = parseIncidentDuration;
/** An incident always ends on its own within a day. */
exports.INCIDENT_MAX_MINUTES = 24 * 60;
exports.INCIDENT_DEFAULT_MINUTES = 60;
/** Most channels one incident edits; each edit is a Discord API call. */
exports.INCIDENT_MAX_CHANNELS = 50;
/** Ordinary timeline events stop being stored past this; counters keep counting. */
exports.INCIDENT_TIMELINE_MAX = 480;
/** Discord's slowmode ceiling (6 hours). */
exports.MAX_SLOWMODE_SECONDS = 21_600;
/** Discord's timeout ceiling (28 days). */
exports.MAX_GATE_TIMEOUT_MINUTES = 28 * 24 * 60;
/** After an incident ends, a join burst may not auto-start another one this soon. */
exports.AUTO_TRIGGER_COOLDOWN_MS = 10 * 60_000;
exports.DEFAULT_INCIDENT_OPTIONS = {
    slowmodeSeconds: 10,
    slowmodeChannelIds: [],
    lockMode: "none",
    lockChannelIds: [],
    joinGate: "timeout",
    minAccountAgeDays: 7,
    gateTimeoutMinutes: 60,
    pauseInvites: false,
    durationMinutes: exports.INCIDENT_DEFAULT_MINUTES,
};
exports.DEFAULT_INCIDENT_CONFIG = {
    autoTrigger: { enabled: false, joins: 10, seconds: 30 },
    defaults: exports.DEFAULT_INCIDENT_OPTIONS,
};
const SNOWFLAKE = /^\d{17,20}$/;
function int(value, min, max, fallback) {
    const n = typeof value === "string" && value.trim() !== "" ? Number(value) : typeof value === "number" ? value : NaN;
    return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : fallback;
}
function ids(value) {
    if (!Array.isArray(value))
        return [];
    return [...new Set(value.filter((v) => typeof v === "string" && SNOWFLAKE.test(v)))].slice(0, exports.INCIDENT_MAX_CHANNELS);
}
function rec(value) {
    return value && typeof value === "object" && !Array.isArray(value) ? value : {};
}
/** Clamps every incident option; unknown or malformed values fall back to the defaults. */
function normalizeIncidentOptions(value, fallback = exports.DEFAULT_INCIDENT_OPTIONS) {
    const o = rec(value);
    const lockMode = o.lockMode === "selected" || o.lockMode === "public" || o.lockMode === "none" ? o.lockMode : fallback.lockMode;
    const joinGate = o.joinGate === "off" || o.joinGate === "timeout" || o.joinGate === "kick" ? o.joinGate : fallback.joinGate;
    return {
        slowmodeSeconds: int(o.slowmodeSeconds, 0, exports.MAX_SLOWMODE_SECONDS, fallback.slowmodeSeconds),
        slowmodeChannelIds: o.slowmodeChannelIds === undefined ? [...fallback.slowmodeChannelIds] : ids(o.slowmodeChannelIds),
        lockMode,
        lockChannelIds: o.lockChannelIds === undefined ? [...fallback.lockChannelIds] : ids(o.lockChannelIds),
        joinGate,
        minAccountAgeDays: int(o.minAccountAgeDays, 1, 365, fallback.minAccountAgeDays),
        gateTimeoutMinutes: int(o.gateTimeoutMinutes, 1, exports.MAX_GATE_TIMEOUT_MINUTES, fallback.gateTimeoutMinutes),
        pauseInvites: typeof o.pauseInvites === "boolean" ? o.pauseInvites : fallback.pauseInvites,
        durationMinutes: int(o.durationMinutes, 1, exports.INCIDENT_MAX_MINUTES, fallback.durationMinutes),
    };
}
function normalizeIncidentConfig(value) {
    const o = rec(value);
    const auto = rec(o.autoTrigger);
    return {
        autoTrigger: {
            enabled: auto.enabled === true,
            joins: int(auto.joins, 3, 500, exports.DEFAULT_INCIDENT_CONFIG.autoTrigger.joins),
            seconds: int(auto.seconds, 5, 600, exports.DEFAULT_INCIDENT_CONFIG.autoTrigger.seconds),
        },
        defaults: normalizeIncidentOptions(o.defaults),
    };
}
/** Which channels an incident changes and how, from a snapshot of the server. */
function planIncidentChanges(channels, options) {
    const visible = channels.filter(c => !c.hidden);
    const byId = new Map(visible.map(c => [c.id, c]));
    const plan = new Map();
    const skipped = [];
    const skip = (c, reason) => {
        if (!skipped.some(s => s.channelId === c.id && s.reason === reason))
            skipped.push({ channelId: c.id, name: c.name, reason });
    };
    const entry = (c) => plan.get(c.id) ?? plan.set(c.id, { channelId: c.id, name: c.name }).get(c.id);
    if (options.slowmodeSeconds > 0) {
        const targets = options.slowmodeChannelIds.length
            ? options.slowmodeChannelIds.map(id => byId.get(id)).filter((c) => Boolean(c))
            : visible.filter(c => c.isPublic && c.kind === "text");
        for (const c of targets) {
            if (c.kind !== "text") {
                skip(c, "slowmode only works in text channels");
                continue;
            }
            if (!c.canEditChannel) {
                skip(c, "Aegis lacks Manage Channels there");
                continue;
            }
            if (c.rateLimitPerUser >= options.slowmodeSeconds)
                continue; // already at least as slow
            entry(c).slowmode = { from: c.rateLimitPerUser, to: options.slowmodeSeconds };
        }
    }
    if (options.lockMode !== "none") {
        const targets = options.lockMode === "selected"
            ? options.lockChannelIds.map(id => byId.get(id)).filter((c) => Boolean(c))
            : visible.filter(c => c.isPublic && c.kind !== "other");
        for (const c of targets) {
            if (c.kind === "other") {
                skip(c, "only text and announcement channels can be locked");
                continue;
            }
            if (!c.canEditOverwrites) {
                skip(c, "Aegis lacks Manage Roles or Send Messages there");
                continue;
            }
            if (c.everyoneSend === "deny")
                continue; // already locked; nothing to restore later
            entry(c).lock = { previous: c.everyoneSend, hadOverwrite: c.hasEveryoneOverwrite };
        }
    }
    const changes = [...plan.values()].filter(c => c.slowmode || c.lock);
    for (const c of changes.slice(exports.INCIDENT_MAX_CHANNELS))
        skipped.push({ channelId: c.channelId, name: c.name, reason: `over the ${exports.INCIDENT_MAX_CHANNELS}-channel limit` });
    return { changes: changes.slice(0, exports.INCIDENT_MAX_CHANNELS), skipped };
}
/**
 * How to undo one change, given the channel as it is now. A value someone
 * changed by hand during the incident is left alone (and noted), so ending
 * an incident never undoes a moderator's own later decision.
 */
function planRestore(change, now) {
    const step = { channelId: change.channelId, name: change.name, notes: [] };
    if (!now) {
        step.notes.push("channel no longer exists");
        return step;
    }
    if (now.hidden) {
        step.notes.push("Aegis can no longer see the channel");
        return step;
    }
    if (change.slowmode) {
        if (now.rateLimitPerUser === change.slowmode.to)
            step.slowmode = change.slowmode.from;
        // Already back where it was (or never reached, if a restart cut the start short): nothing to do.
        else if (now.rateLimitPerUser !== change.slowmode.from)
            step.notes.push(`slowmode was changed to ${now.rateLimitPerUser}s during the incident, so it was kept`);
    }
    if (change.lock) {
        if (now.everyoneSend !== "deny") {
            if (now.everyoneSend !== change.lock.previous)
                step.notes.push("someone unlocked it during the incident, so it was left as is");
        }
        else if (!change.lock.hadOverwrite && now.everyoneOverwriteOnlySendDeny) {
            step.overwrite = { kind: "delete" };
        }
        else {
            step.overwrite = { kind: "set", value: change.lock.previous === "allow" ? true : change.lock.previous === "deny" ? false : null };
        }
    }
    return step;
}
/** Whether a join during an incident is timed out, kicked, or let through. */
function joinGateDecision(options, facts, nowMs) {
    if (options.joinGate === "off")
        return { act: "none", why: "join gate off" };
    // A bot can only join when someone with Manage Server adds it, so it is never gated.
    if (facts.isBot)
        return { act: "none", why: "bots are never gated" };
    const ageDays = (nowMs - facts.accountCreatedAt.getTime()) / 86_400_000;
    const lowTrust = facts.trust ? facts.trust.score < facts.trust.threshold : false;
    if (!(ageDays < options.minAccountAgeDays) && !lowTrust)
        return { act: "none", why: "account old enough" };
    if (!facts.actionable)
        return { act: "none", why: "member is above Aegis in the role list" };
    if (!(ageDays < options.minAccountAgeDays) && facts.trust) {
        return { act: options.joinGate, reason: `Incident join gate: Trust Score ${facts.trust.score} (below ${facts.trust.threshold})` };
    }
    const age = ageDays < 1 ? `${Math.max(0, Math.floor(ageDays * 24))}h` : `${Math.floor(ageDays)}d`;
    return { act: options.joinGate, reason: `Incident join gate: account is ${age} old (minimum ${options.minAccountAgeDays}d)` };
}
/** Counts joins per guild in a sliding window, for the optional auto-trigger. */
class JoinBurstTracker {
    joins = new Map();
    cooldownUntil = new Map();
    /** Records a join and returns how many joins fall within the last `seconds`. */
    record(guildId, nowMs, seconds) {
        const since = nowMs - seconds * 1000;
        const list = (this.joins.get(guildId) ?? []).filter(t => t > since);
        list.push(nowMs);
        // Bounded: nobody configures more than 500 joins, so older entries never matter.
        this.joins.set(guildId, list.slice(-600));
        if (this.joins.size > 5000)
            for (const [g, l] of this.joins)
                if (!l.length || l[l.length - 1] <= since)
                    this.joins.delete(g);
        return list.length;
    }
    /** True when this join pushes the window over the threshold and the guild is not cooling down. */
    shouldTrigger(guildId, nowMs, auto) {
        if (!auto.enabled)
            return false;
        const count = this.record(guildId, nowMs, auto.seconds);
        if (count < auto.joins)
            return false;
        if ((this.cooldownUntil.get(guildId) ?? 0) > nowMs)
            return false;
        this.cooldown(guildId, nowMs);
        return true;
    }
    cooldown(guildId, nowMs, ms = exports.AUTO_TRIGGER_COOLDOWN_MS) {
        this.cooldownUntil.set(guildId, nowMs + ms);
        this.joins.delete(guildId);
    }
}
exports.JoinBurstTracker = JoinBurstTracker;
function formatMinutes(minutes) {
    const m = Math.max(0, Math.round(minutes));
    if (m < 60)
        return `${m}m`;
    const h = Math.floor(m / 60);
    return m % 60 ? `${h}h ${m % 60}m` : `${h}h`;
}
/** Plain-text summary lines for the mod-log report and `/incident status`. */
function summarizeIncident(input) {
    const end = input.endedAt ?? new Date();
    const slowed = input.changes.filter(c => c.slowmode).length;
    const locked = input.changes.filter(c => c.lock).length;
    const lines = [
        `Duration: ${formatMinutes((end.getTime() - input.startedAt.getTime()) / 60_000)}`,
        `Joins: ${input.counts.joins} (gated ${input.counts.gated})`,
        `Channels: ${slowed} slowed, ${locked} locked${input.invitesPaused ? "; invites paused" : ""}`,
        `Cases: ${input.counts.cases} · Messages deleted: ${input.counts.deleted}`,
    ];
    if (input.caseIds.length)
        lines.push(`Case IDs: ${input.caseIds.slice(0, 15).join(", ")}${input.caseIds.length > 15 ? ` and ${input.caseIds.length - 15} more` : ""}`);
    return lines;
}
/** Reads a friendly duration ("90m", "2h", "1d") as minutes, capped at 24 hours. */
function parseIncidentDuration(text, parse) {
    const raw = (text ?? "").trim();
    if (!raw)
        return { minutes: exports.INCIDENT_DEFAULT_MINUTES };
    const seconds = parse(raw);
    if (seconds === null)
        return { error: "I couldn't read that duration. Try `30m`, `2h` or `12h`." };
    const minutes = Math.round(seconds / 60);
    if (minutes < 1)
        return { error: "An incident lasts at least 1 minute." };
    if (minutes > exports.INCIDENT_MAX_MINUTES)
        return { error: "An incident can last at most 24 hours; end it early with `/incident end`." };
    return { minutes };
}
