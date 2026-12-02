"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ACTION_PERMISSION = exports.MEMBER_ACTIONS = exports.TRUST_PAGE_SIZES = void 0;
exports.memberActionRefusal = memberActionRefusal;
exports.memoryDashboardExtras = memoryDashboardExtras;
exports.pageTrustRows = pageTrustRows;
/**
 * Data behind the dashboard pages added in 1.2.3's upgrade round: member
 * lookup and quick actions, global search, analytics, Incident Mode, module
 * switches and settings import. One interface so routes run in tests with the
 * in-memory version below; production uses extrasMongo.ts.
 */
const modmailData_1 = require("./modmailData");
const digestData_1 = require("./digestData");
const economyService_1 = require("../../services/economyService");
const hierarchy_1 = require("../../permissions/hierarchy");
const trustEngine_1 = require("../../services/trustEngine");
/** Page sizes offered for the Trust page's member list. */
exports.TRUST_PAGE_SIZES = [25, 50, 100];
exports.MEMBER_ACTIONS = ["warn", "timeout", "untimeout", "kick", "ban"];
/** Which Discord permission each quick action needs, as its slash command does. */
exports.ACTION_PERMISSION = {
    warn: "ModerateMembers", timeout: "ModerateMembers", untimeout: "ModerateMembers", kick: "KickMembers", ban: "BanMembers",
};
/**
 * The hierarchy rule for a quick action, before anything is sent to Discord:
 * nobody acts on themselves or the owner, the viewer must outrank the member
 * (owner exempt), and Aegis must be able to do it. Returns the refusal text, or null.
 */
function memberActionRefusal(input) {
    const m = input.member;
    if (m.id === input.viewerId)
        return "You can't take moderation action on yourself.";
    if (m.owner)
        return "Nobody can take moderation action on the server owner.";
    if (input.action === "warn") {
        if (m.bot)
            return "Bots can't be warned.";
    }
    const needsMember = input.action !== "ban" && input.action !== "warn";
    if (needsMember && !m.inServer)
        return "They are not in the server any more.";
    if (m.inServer) {
        if (input.viewerTop === null && input.ownerId !== input.viewerId)
            return "Your roles could not be checked just now. Reload and try again.";
        const ok = (0, hierarchy_1.outranks)({ ownerId: input.ownerId ?? "", actorId: input.viewerId, targetId: m.id, actorTopPosition: input.viewerTop ?? -1, targetTopPosition: m.topRolePosition });
        if (!ok)
            return "Their highest role is equal to or above yours, so you can't act on them (the same rule as the slash commands).";
    }
    if ((input.action === "timeout" || input.action === "untimeout") && !m.botCan.timeout)
        return "Aegis can't time them out: their highest role is above Aegis's, or Aegis lacks Moderate Members.";
    if (input.action === "kick" && !m.botCan.kick)
        return "Aegis can't kick them: their highest role is above Aegis's, or Aegis lacks Kick Members.";
    if (input.action === "ban" && m.inServer && !m.botCan.ban)
        return "Aegis can't ban them: their highest role is above Aegis's, or Aegis lacks Ban Members.";
    if (input.action === "untimeout" && !(m.timeoutUntil && m.timeoutUntil.getTime() > Date.now()))
        return "They are not timed out.";
    return null;
}
/* Memory version (tests and local previews) */
function memoryDashboardExtras(seed = {}) {
    const actions = [];
    const saved = { incident: [], modules: [], import: [], trust: [] };
    const members = seed.members ?? [];
    const emptyIncidents = {
        active: async () => null, list: async () => [], get: async () => null,
        start: async () => ({ ok: false, error: "busy" }), end: async () => ({ ok: false, error: "not_active" }),
    };
    return {
        actions, saved,
        member: async (_g, id) => members.find(m => m.id === id) ?? null,
        memberRecords: async (_g, id) => seed.records?.[id] ?? { cases: [], warnings: [], notes: [] },
        memberAction: async (guildId, userId, input, actor) => { actions.push({ guildId, userId, input, by: actor.userId }); return { ok: true, caseId: input.action === "untimeout" ? null : `case-${actions.length}` }; },
        searchMembers: async (_g, q, limit) => members.filter(m => m.id === q || m.username.toLowerCase().includes(q.toLowerCase()) || (m.globalName ?? "").toLowerCase().includes(q.toLowerCase())).slice(0, limit).map(m => ({ id: m.id, name: m.globalName ?? m.username, avatarUrl: m.avatarUrl })),
        searchCases: async (_g, q) => Object.values(seed.records ?? {}).flatMap(r => [...r.cases, ...r.warnings]).filter(c => c.id === q || c.userId === q || c.reason.toLowerCase().includes(q.toLowerCase())).slice(0, 15),
        analytics: async (_g, days) => seed.analytics ?? { days: Array.from({ length: days }, (_, i) => `d${i}`), joins: new Array(days).fill(0), leaves: new Array(days).fill(0), cases: new Array(days).fill(0), automod: new Array(days).fill(0), casesByType: [], casesByModerator: [], automodByRule: [] },
        incidents: seed.incidents ?? emptyIncidents,
        trust: {
            overview: async () => ({ config: (0, trustEngine_1.normalizeTrustConfig)(saved.trust.at(-1)), scored: 0, truncated: false, distribution: new Array(10).fill(0), average: null, lowCount: 0, lowest: [], ...seed.trust?.overview }),
            member: async (_g, id) => seed.trust?.members?.[id] ?? null,
            members: async (_g, q) => pageTrustRows(seed.trust?.list ?? [], q),
            saveConfig: async (_g, c) => { saved.trust.push(c); },
        },
        modmail: seed.modmail ?? (0, modmailData_1.memoryModmailDashboard)(),
        digest: seed.digest ?? (0, digestData_1.memoryDigestDashboard)(),
        economy: seed.economy ?? (0, economyService_1.memoryEconomy)().service,
        saveIncidentConfig: async (_g, c) => { saved.incident.push(c); },
        saveModuleSwitches: async (_g, s) => { saved.modules.push(s); },
        applySettingsImport: async (_g, u, a, e) => { saved.import.push({ update: u, automod: a, economy: e }); },
    };
}
/**
 * Cursor paging over rows sorted by user ID, the order Discord's member list
 * uses. Shared by the in-memory store and tests.
 */
function pageTrustRows(all, q) {
    const sorted = [...all].sort((a, b) => (BigInt(a.userId) < BigInt(b.userId) ? -1 : 1));
    const start = q.after ? sorted.findIndex(r => BigInt(r.userId) > BigInt(q.after)) : 0;
    const slice = start < 0 ? [] : sorted.slice(start, start + q.per);
    const more = start >= 0 && start + q.per < sorted.length;
    return { rows: q.lowOnly ? slice.filter(r => r.low) : slice, next: more && slice.length ? slice[slice.length - 1].userId : null, scanned: slice.length };
}
