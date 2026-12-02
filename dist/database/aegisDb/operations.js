"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.compact = exports.stats = exports.caseRefKey = exports.caseCounterKey = exports.caseKey = void 0;
exports.ensureCaseIndex = ensureCaseIndex;
exports.resolveCase = resolveCase;
exports.health = health;
exports.getGuildConfig = getGuildConfig;
exports.putGuildConfig = putGuildConfig;
exports.deleteGuildConfig = deleteGuildConfig;
exports.listCases = listCases;
exports.createCase = createCase;
exports.getCase = getCase;
exports.patchCase = patchCase;
exports.createWarning = createWarning;
exports.leaderboard = leaderboard;
exports.getEconomy = getEconomy;
exports.transactEconomy = transactEconomy;
exports.purgeGuild = purgeGuild;
exports.retention = retention;
const guildData_1 = require("./guildData");
const validation_1 = require("./validation");
const res = (status, body) => ({ status, body });
const badRequest = (error) => res(400, { error });
// ── Case keys ───────────────────────────────────────────────────────────────
/** `cases` collection: the case record. */
const caseKey = (guildId, id) => `case:${guildId}:${id}`;
exports.caseKey = caseKey;
/** `counters` collection: the highest case id allocated in the guild. */
const caseCounterKey = (guildId) => `case:${guildId}`;
exports.caseCounterKey = caseCounterKey;
/** `case_refs` collection: the bot's case reference (Mongo _id) → numeric case id. */
const caseRefKey = (guildId, ref) => `case_ref:${guildId}:${ref}`;
exports.caseRefKey = caseRefKey;
/**
 * Seeds the guild's case counter and case_ref index from a one-time scan when
 * the counter is missing (data written before the index existed). Once the
 * counter exists this is a single map lookup and never scans again.
 */
function ensureCaseIndex(db, guildId) {
    if (db.get("counters", (0, exports.caseCounterKey)(guildId)) !== null)
        return;
    let max = 0;
    for (const [, val] of db.prefixScan("cases", `case:${guildId}:`)) {
        const c = val;
        const id = Number(c.case_id) || 0;
        if (id > max)
            max = id;
        if (c.case_ref && db.get("case_refs", (0, exports.caseRefKey)(guildId, c.case_ref)) === null) {
            db.put("case_refs", (0, exports.caseRefKey)(guildId, c.case_ref), id);
        }
    }
    // Written last: if the process dies mid-backfill the next call scans again.
    db.put("counters", (0, exports.caseCounterKey)(guildId), max);
}
/** Finds a case by numeric AegisDB id or by the bot's case reference, without scanning. */
function resolveCase(db, guildId, caseId) {
    if (/^\d+$/.test(caseId)) {
        const key = (0, exports.caseKey)(guildId, Number(caseId));
        const val = db.get("cases", key);
        return val ? [key, val] : null;
    }
    if (!(0, validation_1.isCaseRef)(caseId))
        return null;
    ensureCaseIndex(db, guildId);
    const id = db.get("case_refs", (0, exports.caseRefKey)(guildId, caseId));
    if (typeof id !== "number")
        return null;
    const key = (0, exports.caseKey)(guildId, id);
    const val = db.get("cases", key);
    // A ref whose case never landed (crash between the two writes) is no match.
    return val && val.case_ref === caseId ? [key, val] : null;
}
// ── Service ─────────────────────────────────────────────────────────────────
function health(db) {
    return res(200, {
        status: "ok",
        service: "aegis-db",
        version: "0.1.0",
        uptime_seconds: db.stats().uptime_seconds ?? 0,
    });
}
const stats = (db) => res(200, db.stats());
exports.stats = stats;
const compact = (db) => res(200, db.compact());
exports.compact = compact;
// ── Guild config ────────────────────────────────────────────────────────────
function getGuildConfig(db, guildId) {
    if (!(0, validation_1.isSnowflake)(guildId))
        return badRequest("guild id must be a Discord snowflake");
    const val = db.get("guild_configs", `cfg:${guildId}`);
    return val ? res(200, val) : res(404, { error: "Guild config not found" });
}
function putGuildConfig(db, guildId, body) {
    if (!(0, validation_1.isSnowflake)(guildId))
        return badRequest("guild id must be a Discord snowflake");
    db.put("guild_configs", `cfg:${guildId}`, body);
    return res(200, body);
}
function deleteGuildConfig(db, guildId) {
    if (!(0, validation_1.isSnowflake)(guildId))
        return badRequest("guild id must be a Discord snowflake");
    db.delete("guild_configs", `cfg:${guildId}`);
    return res(200, { status: "deleted", guild_id: guildId });
}
function listCases(db, guildId, query = {}) {
    if (!(0, validation_1.isSnowflake)(guildId))
        return badRequest("guild id must be a Discord snowflake");
    const uid = query.user_id ?? null;
    const act = query.action ?? null;
    if (uid !== null && !(0, validation_1.isSnowflake)(uid))
        return badRequest("user_id must be a Discord snowflake");
    if (act !== null && !(0, validation_1.isModerationAction)(act.toLowerCase()))
        return badRequest("unknown action");
    const skip = (0, validation_1.queryInt)(query.skip ?? null, "skip", 0, 0);
    const limit = (0, validation_1.queryInt)(query.limit ?? null, "limit", 50, 1, 200);
    if (!skip.ok)
        return badRequest(skip.error);
    if (!limit.ok)
        return badRequest(limit.error);
    let list = db.prefixScan("cases", `case:${guildId}:`).map(([, val]) => val);
    if (uid)
        list = list.filter((c) => c.target_id === uid);
    if (act)
        list = list.filter((c) => c.action.toLowerCase() === act.toLowerCase());
    list.sort((a, b) => b.case_id - a.case_id);
    const cases = list.slice(skip.value, skip.value + limit.value);
    return res(200, { guild_id: guildId, total: list.length, skip: skip.value, limit: limit.value, cases });
}
/**
 * Records a case. Ids come from the guild's counter (O(1)); a `case_ref` seen
 * before returns the existing case with 200, so retries are idempotent.
 */
function createCase(db, guildId, body) {
    if (!(0, validation_1.isSnowflake)(guildId))
        return badRequest("guild id must be a Discord snowflake");
    const check = (0, validation_1.validateCaseInput)(body);
    if (!check.ok)
        return badRequest(check.error);
    const input = check.value;
    ensureCaseIndex(db, guildId);
    if (input.case_ref) {
        const dup = resolveCase(db, guildId, input.case_ref);
        if (dup)
            return res(200, dup[1]);
    }
    let nextId = db.increment("counters", (0, exports.caseCounterKey)(guildId));
    // Defensive: never overwrite an existing case if the counter ever lagged.
    while (db.get("cases", (0, exports.caseKey)(guildId, nextId)) !== null) {
        nextId = db.increment("counters", (0, exports.caseCounterKey)(guildId));
    }
    const record = {
        case_id: nextId,
        ...(input.case_ref ? { case_ref: input.case_ref } : {}),
        guild_id: guildId,
        target_id: input.target_id,
        target_tag: input.target_tag,
        mod_id: input.mod_id,
        mod_tag: input.mod_tag,
        action: input.action,
        reason: input.reason,
        created_at: Date.now(),
        duration_ms: input.duration_ms,
        revoked: false,
    };
    // Ref first: a crash between the writes leaves a dangling ref (ignored by
    // resolveCase), never a case that a retry could duplicate.
    if (input.case_ref)
        db.put("case_refs", (0, exports.caseRefKey)(guildId, input.case_ref), nextId);
    db.put("cases", (0, exports.caseKey)(guildId, nextId), record);
    return res(201, record);
}
function getCase(db, guildId, caseId) {
    if (!(0, validation_1.isSnowflake)(guildId))
        return badRequest("guild id must be a Discord snowflake");
    if (!/^\d+$/.test(caseId) && !(0, validation_1.isCaseRef)(caseId))
        return badRequest("invalid case id");
    const found = resolveCase(db, guildId, caseId);
    return found ? res(200, found[1]) : res(404, { error: "Case not found" });
}
function patchCase(db, guildId, caseId, body) {
    if (!(0, validation_1.isSnowflake)(guildId))
        return badRequest("guild id must be a Discord snowflake");
    if (!/^\d+$/.test(caseId) && !(0, validation_1.isCaseRef)(caseId))
        return badRequest("invalid case id");
    const check = (0, validation_1.validateCasePatch)(body);
    if (!check.ok)
        return badRequest(check.error);
    const found = resolveCase(db, guildId, caseId);
    if (!found)
        return res(404, { error: "Case not found" });
    const [key, current] = found;
    const patch = check.value;
    const next = { ...current };
    if (patch.reason !== undefined)
        next.reason = patch.reason;
    if (patch.revoked !== undefined) {
        next.revoked = patch.revoked;
        next.revoked_by = patch.revoked_by;
        next.revoked_reason = patch.revoked_reason;
    }
    db.put("cases", key, next);
    return res(200, next);
}
// ── Warnings ────────────────────────────────────────────────────────────────
function createWarning(db, guildId, body) {
    if (!(0, validation_1.isSnowflake)(guildId))
        return badRequest("guild id must be a Discord snowflake");
    const check = (0, validation_1.validateWarningInput)(body);
    if (!check.ok)
        return badRequest(check.error);
    const { warn_ref: warnRef, ...input } = check.value;
    // A caller-supplied ref makes the key deterministic, so retries overwrite.
    const warnId = warnRef ?? `w_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
    const record = {
        warn_id: warnId,
        guild_id: guildId,
        ...input,
        created_at: Date.now(),
        active: true,
    };
    db.put("warnings", `warn:${guildId}:${input.user_id}:${warnId}`, record);
    return res(201, record);
}
// ── Economy ─────────────────────────────────────────────────────────────────
function defaultAccount(guildId, userId) {
    return { guild_id: guildId, user_id: userId, wallet: 0, bank: 0, bank_capacity: 5000, daily_streak: 0 };
}
function leaderboard(db, guildId, rawLimit = null) {
    if (!(0, validation_1.isSnowflake)(guildId))
        return badRequest("guild id must be a Discord snowflake");
    const limit = (0, validation_1.queryInt)(rawLimit, "limit", 10, 1, 100);
    if (!limit.ok)
        return badRequest(limit.error);
    const list = db.prefixScan("economy", `eco:${guildId}:`).map(([, val]) => {
        const rec = val;
        return {
            user_id: rec.user_id,
            wallet: rec.wallet || 0,
            bank: rec.bank || 0,
            net_worth: (rec.wallet || 0) + (rec.bank || 0),
        };
    });
    list.sort((a, b) => b.net_worth - a.net_worth);
    const top = list.slice(0, limit.value).map((item, idx) => ({ rank: idx + 1, ...item }));
    return res(200, { guild_id: guildId, count: top.length, leaderboard: top });
}
function getEconomy(db, guildId, userId) {
    if (!(0, validation_1.isSnowflake)(guildId) || !(0, validation_1.isSnowflake)(userId))
        return badRequest("guild and user ids must be Discord snowflakes");
    return res(200, db.get("economy", `eco:${guildId}:${userId}`) ?? defaultAccount(guildId, userId));
}
function transactEconomy(db, guildId, userId, body) {
    if (!(0, validation_1.isSnowflake)(guildId) || !(0, validation_1.isSnowflake)(userId))
        return badRequest("guild and user ids must be Discord snowflakes");
    const check = (0, validation_1.validateTransact)(body);
    if (!check.ok)
        return badRequest(check.error);
    const { kind, amount } = check.value;
    const key = `eco:${guildId}:${userId}`;
    // Work on a copy so a rejected transaction never mutates the stored record.
    const stored = db.get("economy", key);
    const record = { ...(stored ?? defaultAccount(guildId, userId)) };
    if (kind === "deposit") {
        if (amount <= 0)
            return badRequest("Amount must be positive");
        if (record.wallet < amount)
            return badRequest("Insufficient wallet funds");
        const space = Math.max(0, record.bank_capacity - record.bank);
        if (amount > space)
            return badRequest("Exceeds bank capacity");
        record.wallet -= amount;
        record.bank += amount;
    }
    else if (kind === "withdraw") {
        if (amount <= 0)
            return badRequest("Amount must be positive");
        if (record.bank < amount)
            return badRequest("Insufficient bank funds");
        record.bank -= amount;
        record.wallet += amount;
    }
    else if (kind === "add_wallet") {
        record.wallet = Math.max(0, record.wallet + amount);
    }
    else if (kind === "set_wallet") {
        record.wallet = Math.max(0, amount);
    }
    else if (kind === "add_bank") {
        record.bank = Math.max(0, record.bank + amount);
    }
    db.put("economy", key, record);
    return res(200, record);
}
/** Deletes every key Aegis keeps for one server. */
function purgeGuild(db, guildId) {
    if (!(0, validation_1.isSnowflake)(guildId))
        return badRequest("guild id must be a Discord snowflake");
    return res(200, { guild_id: guildId, deleted: (0, guildData_1.purgeAegisGuild)(db, guildId) });
}
/** Deletes the case and warning copies past their retention window. */
function retention(db, nowMs = Date.now()) {
    return res(200, { results: (0, guildData_1.sweepAegisRetention)(db, nowMs) });
}
