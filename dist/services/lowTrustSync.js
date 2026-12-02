"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.SWEEP_EDIT_GAP_MS = exports.SWEEP_MAX_EDITS = exports.SWEEP_BATCH = exports.SWEEP_INTERVAL_MS = exports.RECHECK_QUEUE_MAX = exports.RECHECK_DELAY_MS = void 0;
exports.lowTrustRoleAction = lowTrustRoleAction;
exports.applyLowTrustAction = applyLowTrustAction;
exports.recheckMember = recheckMember;
exports.sweepGuild = sweepGuild;
exports.queueRecheck = queueRecheck;
exports.queueGuildSweep = queueGuildSweep;
exports.startLowTrustSync = startLowTrustSync;
exports.cancelGuildRechecks = cancelGuildRechecks;
exports.stopLowTrustSync = stopLowTrustSync;
const trustEngine_1 = require("./trustEngine");
const trustService_1 = require("./trustService");
const trustHooks_1 = require("./trustHooks");
const logger_1 = require("../utils/logger");
/** Wait after a case or warning change before rescoring, so bursts collapse into one check. */
exports.RECHECK_DELAY_MS = 15_000;
/** Most members waiting for a recheck at once; more are dropped (the sweep catches them later). */
exports.RECHECK_QUEUE_MAX = 1_000;
exports.SWEEP_INTERVAL_MS = 6 * 60 * 60_000;
const FIRST_SWEEP_DELAY_MS = 10 * 60_000;
/** Members scored per server per sweep; the next sweep carries on where this one stopped. */
exports.SWEEP_BATCH = 1_000;
/** Role edits per server per sweep. */
exports.SWEEP_MAX_EDITS = 50;
/** Pause between role edits in a sweep, well inside Discord's per-route limits. */
exports.SWEEP_EDIT_GAP_MS = 1_000;
const GUILD_SWEEP_DELAY_MS = 30_000;
/** What to do with the low-trust role for one member. Pure; tested directly. */
function lowTrustRoleAction(config, score, hasRole, role) {
    if (!config.enabled || !config.lowTrustRoleId)
        return { action: "none", why: "low-trust role off" };
    const low = (0, trustEngine_1.isLowTrust)(score, config);
    if (low && hasRole)
        return { action: "none", why: "already has the role" };
    if (!low && !hasRole)
        return { action: "none", why: "not low trust" };
    if (!role)
        return { action: "none", why: "role missing" };
    if (role.managed || !role.editable)
        return { action: "none", why: "role is above Aegis or managed" };
    return low
        ? { action: "add", why: `Trust Score ${score} below ${config.lowThreshold}` }
        : { action: "remove", why: `Trust Score ${score}, no longer below ${config.lowThreshold}` };
}
/** Applies the decision for one member. Resolves to what was done; never throws. */
async function applyLowTrustAction(member, config, score, role) {
    if (member.user.bot || !config.lowTrustRoleId)
        return "none";
    const roleId = config.lowTrustRoleId;
    const decision = lowTrustRoleAction(config, score, member.roles.cache.has(roleId), role);
    if (decision.action === "none")
        return "none";
    try {
        if (decision.action === "add")
            await member.roles.add(roleId, decision.why);
        else
            await member.roles.remove(roleId, decision.why);
        return decision.action;
    }
    catch (err) {
        logger_1.logger.warn(`Low-trust role ${decision.action} failed for ${member.id}:`, err);
        return "none";
    }
}
function roleFacts(guild, roleId) {
    const role = guild.roles.cache.get(roleId);
    return role ? { editable: role.editable, managed: role.managed } : null;
}
/** Rescores one member now and adds or removes the role. */
async function recheckMember(client, guildId, userId) {
    const guild = client.guilds.cache.get(guildId);
    if (!guild)
        return "none";
    const config = await (0, trustService_1.getTrustConfig)(guildId);
    if (!config.enabled || !config.lowTrustRoleId)
        return "none";
    const member = guild.members.cache.get(userId) ?? await guild.members.fetch(userId).catch(() => null);
    if (!member || member.user.bot)
        return "none";
    const trust = await (0, trustService_1.getMemberTrust)((0, trustService_1.subjectFromMember)(member), { fresh: true, preset: config.preset });
    return applyLowTrustAction(member, config, trust.score, roleFacts(guild, config.lowTrustRoleId));
}
const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));
/** Where each server's sweep stopped, so large servers are covered over several passes. */
const sweepOffsets = new Map();
/** One sweep pass over one server. Returns the number of role edits made. */
async function sweepGuild(guild, gapMs = exports.SWEEP_EDIT_GAP_MS) {
    const config = await (0, trustService_1.getTrustConfig)(guild.id);
    if (!config.enabled || !config.lowTrustRoleId) {
        sweepOffsets.delete(guild.id);
        return 0;
    }
    const role = roleFacts(guild, config.lowTrustRoleId);
    if (!role || role.managed || !role.editable)
        return 0;
    const all = [...guild.members.cache.values()].filter(m => !m.user.bot);
    if (!all.length)
        return 0;
    const start = (sweepOffsets.get(guild.id) ?? 0) % all.length;
    const batch = all.slice(start, start + exports.SWEEP_BATCH);
    sweepOffsets.set(guild.id, start + batch.length >= all.length ? 0 : start + batch.length);
    (0, trustService_1.clearTrustCache)(guild.id);
    const scored = await (0, trustService_1.scoreMembers)(guild, batch, config);
    const byId = new Map(batch.map(m => [m.id, m]));
    let edits = 0;
    for (const row of scored) {
        if (edits >= exports.SWEEP_MAX_EDITS)
            break;
        const member = byId.get(row.userId);
        if (!member)
            continue;
        const hasRole = member.roles.cache.has(config.lowTrustRoleId);
        if ((0, trustEngine_1.isLowTrust)(row.result.score, config) === hasRole)
            continue;
        const done = await applyLowTrustAction(member, config, row.result.score, role);
        if (done !== "none") {
            edits++;
            if (gapMs > 0)
                await sleep(gapMs);
        }
    }
    if (edits)
        logger_1.logger.info(`Low-trust role sweep in ${guild.id}: ${edits} change(s)`);
    return edits;
}
let sweepTimer = null;
let firstTimer = null;
let sweeping = false;
const pending = new Map();
const guildSweeps = new Map();
let activeClient = null;
async function sweepAll(client) {
    if (sweeping)
        return;
    sweeping = true;
    try {
        for (const guild of client.guilds.cache.values()) {
            await sweepGuild(guild).catch(err => logger_1.logger.warn(`Low-trust role sweep failed in ${guild.id}:`, err));
        }
    }
    finally {
        sweeping = false;
    }
}
/** Queues a debounced recheck of one member. Returns false when the queue is full. */
function queueRecheck(guildId, userId) {
    const client = activeClient;
    if (!client)
        return false;
    const key = `${guildId}:${userId}`;
    const existing = pending.get(key);
    if (existing)
        clearTimeout(existing);
    else if (pending.size >= exports.RECHECK_QUEUE_MAX)
        return false;
    const timer = setTimeout(() => {
        pending.delete(key);
        recheckMember(client, guildId, userId).catch(err => logger_1.logger.warn(`Low-trust recheck failed in ${guildId}:`, err));
    }, exports.RECHECK_DELAY_MS);
    timer.unref?.();
    pending.set(key, timer);
    return true;
}
/** Sweeps one server soon, such as after its trust settings change. Debounced per server. */
function queueGuildSweep(guildId) {
    const client = activeClient;
    if (!client)
        return;
    const existing = guildSweeps.get(guildId);
    if (existing)
        clearTimeout(existing);
    const timer = setTimeout(() => {
        guildSweeps.delete(guildId);
        sweepOffsets.delete(guildId);
        const guild = client.guilds.cache.get(guildId);
        if (guild)
            sweepGuild(guild).catch(err => logger_1.logger.warn(`Low-trust role sweep failed in ${guildId}:`, err));
    }, GUILD_SWEEP_DELAY_MS);
    timer.unref?.();
    guildSweeps.set(guildId, timer);
}
/** Installs the case/warning hook and starts the periodic sweep. Safe to call twice. */
function startLowTrustSync(client) {
    stopLowTrustSync();
    activeClient = client;
    (0, trustHooks_1.setTrustChangeSink)((guildId, userId) => { queueRecheck(guildId, userId); });
    firstTimer = setTimeout(() => { sweepAll(client).catch(() => undefined); }, FIRST_SWEEP_DELAY_MS);
    firstTimer.unref?.();
    sweepTimer = setInterval(() => { sweepAll(client).catch(() => undefined); }, exports.SWEEP_INTERVAL_MS);
    sweepTimer.unref?.();
}
/** Cancels queued member rechecks and the debounced sweep for one server. Returns how many were cancelled. */
function cancelGuildRechecks(guildId) {
    let cancelled = 0;
    for (const [key, t] of pending) {
        if (!key.startsWith(`${guildId}:`))
            continue;
        clearTimeout(t);
        pending.delete(key);
        cancelled++;
    }
    const sweep = guildSweeps.get(guildId);
    if (sweep) {
        clearTimeout(sweep);
        guildSweeps.delete(guildId);
        cancelled++;
    }
    return cancelled;
}
function stopLowTrustSync() {
    (0, trustHooks_1.setTrustChangeSink)(null);
    activeClient = null;
    if (firstTimer)
        clearTimeout(firstTimer);
    if (sweepTimer)
        clearInterval(sweepTimer);
    firstTimer = null;
    sweepTimer = null;
    for (const t of pending.values())
        clearTimeout(t);
    for (const t of guildSweeps.values())
        clearTimeout(t);
    pending.clear();
    guildSweeps.clear();
}
