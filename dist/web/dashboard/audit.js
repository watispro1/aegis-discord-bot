"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.DEFAULT_FIELD_LABELS = exports.DEFAULT_LIST_KEYS = exports.AUDIT_SUMMARY_MAX = void 0;
exports.memoryAuditStore = memoryAuditStore;
exports.mongoAuditStore = mongoAuditStore;
exports.describeChanges = describeChanges;
/**
 * The dashboard's own audit trail: every change made through the dashboard,
 * per server, with who made it. Shown on /dashboard/:guildId/activity.
 * Recording never blocks or fails a save; a write error is only logged.
 */
const mongo_1 = require("../../database/mongo");
const logger_1 = require("../../utils/logger");
exports.AUDIT_SUMMARY_MAX = 600;
function clean(entry) {
    return {
        guildId: entry.guildId,
        userId: entry.userId,
        username: entry.username.slice(0, 64),
        action: entry.action.slice(0, 64),
        target: entry.target ? entry.target.slice(0, 100) : null,
        summary: entry.summary.slice(0, exports.AUDIT_SUMMARY_MAX),
        createdAt: entry.createdAt ?? new Date(),
    };
}
function memoryAuditStore() {
    const rows = [];
    return {
        async record(entry) {
            rows.push(clean(entry));
        },
        async list(guildId, { page, perPage }) {
            const mine = rows.filter(r => r.guildId === guildId).sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
            return { items: mine.slice((page - 1) * perPage, page * perPage), total: mine.length };
        },
        all: () => rows.slice(),
    };
}
function mongoAuditStore() {
    return {
        async record(entry) {
            try {
                await mongo_1.DashboardAuditModel.create(clean(entry));
            }
            catch (err) {
                logger_1.logger.warn(`Dashboard audit write failed: ${err?.message ?? err}`);
            }
        },
        async list(guildId, { page, perPage }) {
            const [docs, total] = await Promise.all([
                mongo_1.DashboardAuditModel.find({ guildId }).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * perPage).limit(perPage).lean(),
                mongo_1.DashboardAuditModel.countDocuments({ guildId }),
            ]);
            return {
                items: docs.map(d => ({
                    guildId: d.guildId,
                    userId: d.userId,
                    username: d.username,
                    action: d.action,
                    target: d.target ?? null,
                    summary: d.summary ?? "",
                    createdAt: new Date(d.createdAt),
                })),
                total,
            };
        },
    };
}
/** Form keys that hold lists (word list one per line; picked IDs comma-joined). */
exports.DEFAULT_LIST_KEYS = {
    words_list: "\n",
    links_allowedDomains: "\n",
    invites_allowedCodes: "\n",
    exempt_roles: ",",
    exempt_channels: ",",
    ignoredChannels: ",",
    ignoredRoles: ",",
};
/** Friendlier names for the list fields in the activity log. */
exports.DEFAULT_FIELD_LABELS = {
    words_list: "blocked words",
    links_allowedDomains: "allowed link domains",
    invites_allowedCodes: "allowed invites",
    timeoutMinutes: "automod timeout minutes",
    exempt_roles: "exempt roles",
    exempt_channels: "exempt channels",
    ignoredChannels: "ignored channels",
    ignoredRoles: "ignored roles",
};
/**
 * Human-readable list of what changed between two flattened forms, e.g.
 * `threshold: 3 → 5; selfStar: off → on`. Keys in `labels` get friendlier
 * names; long values are shortened.
 */
function describeChanges(before, after, labels = exports.DEFAULT_FIELD_LABELS, 
/** Keys holding lists, with their separator; reported as added and removed items. */
lists = exports.DEFAULT_LIST_KEYS) {
    const show = (v) => {
        if (v === undefined || v === "")
            return "(none)";
        if (typeof v === "boolean")
            return v ? "on" : "off";
        const one = v.replace(/\s+/g, " ");
        return one.length > 60 ? `${one.slice(0, 57)}…` : one;
    };
    const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])];
    const parts = [];
    for (const key of keys) {
        if (before[key] === after[key])
            continue;
        if ((before[key] ?? "") === (after[key] ?? ""))
            continue;
        const sep = lists[key];
        if (sep !== undefined) {
            const split = (v) => (typeof v === "string" ? v.split(sep).map(x => x.trim()).filter(Boolean) : []);
            const old = split(before[key]);
            const now = split(after[key]);
            const added = now.filter(x => !old.includes(x));
            const removed = old.filter(x => !now.includes(x));
            const list = (xs) => (xs.length > 5 ? `${xs.slice(0, 5).join(", ")} and ${xs.length - 5} more` : xs.join(", "));
            const bits = [added.length ? `+${list(added)}` : "", removed.length ? `-${list(removed)}` : ""].filter(Boolean);
            if (bits.length)
                parts.push(`${labels[key] ?? key}: ${bits.join(" ")}`);
            continue;
        }
        parts.push(`${labels[key] ?? key}: ${show(before[key])} → ${show(after[key])}`);
    }
    return parts.join("; ");
}
