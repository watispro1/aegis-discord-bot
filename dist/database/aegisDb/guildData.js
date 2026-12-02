"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.AEGIS_RETENTION = exports.AEGIS_GUILD_COLLECTIONS = void 0;
exports.purgeAegisGuild = purgeAegisGuild;
exports.aegisGuildIds = aegisGuildIds;
exports.sweepAegisRetention = sweepAegisRetention;
const DAY_MS = 86_400_000;
const YEAR = 365;
/** AegisDB collections. Every key is `<kind>:<guildId>[:...]`, so the purge matches on the second segment. */
exports.AEGIS_GUILD_COLLECTIONS = [
    "guild_configs", "cases", "warnings", "economy", "starboard", "tickets", "reminders", "counters", "case_refs",
];
/** AegisDB copies with a documented window: the same year as their Mongo originals. */
exports.AEGIS_RETENTION = {
    cases: { field: "created_at", days: YEAR },
    warnings: { field: "created_at", days: YEAR },
};
/** Deletes every AegisDB key whose second segment is the guild ID. Returns how many went. */
function purgeAegisGuild(engine, guildId) {
    let deleted = 0;
    for (const col of exports.AEGIS_GUILD_COLLECTIONS) {
        for (const [key] of engine.prefixScan(col, "")) {
            if (key.split(":")[1] === guildId && engine.delete(col, key))
                deleted++;
        }
    }
    return deleted;
}
/** Guild IDs that have at least one AegisDB key. */
function aegisGuildIds(engine) {
    const ids = new Set();
    for (const col of exports.AEGIS_GUILD_COLLECTIONS) {
        for (const [key] of engine.prefixScan(col, "")) {
            const id = key.split(":")[1];
            if (id)
                ids.add(id);
        }
    }
    return [...ids];
}
/** Deletes the case and warning copies past their window, and the case references that pointed at them. */
function sweepAegisRetention(engine, nowMs) {
    const out = [];
    const goneCases = new Set();
    for (const [col, rule] of Object.entries(exports.AEGIS_RETENTION)) {
        const cutoff = nowMs - rule.days * DAY_MS;
        let deleted = 0;
        for (const [key, value] of engine.prefixScan(col, "")) {
            const at = value?.[rule.field];
            if (typeof at !== "number" || at >= cutoff)
                continue;
            if (!engine.delete(col, key))
                continue;
            deleted++;
            if (col === "cases")
                goneCases.add(key.split(":").slice(1, 3).join(":"));
        }
        out.push({ store: `aegisdb:${col}`, deleted });
    }
    let refs = 0;
    for (const [key, value] of engine.prefixScan("case_refs", "")) {
        const guildId = key.split(":")[1];
        if (goneCases.has(`${guildId}:${String(value)}`) && engine.delete("case_refs", key))
            refs++;
    }
    out.push({ store: "aegisdb:case_refs", deleted: refs });
    return out;
}
