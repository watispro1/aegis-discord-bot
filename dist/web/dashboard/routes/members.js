"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.registerMemberRoutes = registerMemberRoutes;
const permissions_1 = require("../permissions");
const extras_1 = require("../extras");
const extrasValidation_1 = require("../extrasValidation");
const members_1 = require("../views/members");
const layout_1 = require("../views/layout");
function registerMemberRoutes(router, k) {
    const { deps, extras, send, fail, actorOf, logAudit, noticeParam, missingPermission, guildGet, guildPost } = k;
    const locals = (res) => res.locals.dash.ctx;
    router.get("/:guildId/members", ...guildGet, async (req, res, next) => {
        try {
            const ctx = locals(res);
            const q = (0, extrasValidation_1.searchQuery)(req.query);
            // A bare user ID goes straight to their page (people who left included).
            if ((0, permissions_1.isSnowflake)(q))
                return res.redirect(302, `/dashboard/${ctx.guild.id}/members/${q}`);
            const members = q ? await extras.searchMembers(ctx.guild.id, q, 25) : [];
            send(res, (0, members_1.renderMemberSearch)(deps.site, ctx, { q, members, noticeCode: noticeParam(req) }));
        }
        catch (err) {
            next(err);
        }
    });
    router.get("/:guildId/members/:userId", ...guildGet, async (req, res, next) => {
        try {
            const ctx = locals(res);
            const userId = String(req.params.userId);
            if (!(0, permissions_1.isSnowflake)(userId))
                return fail(res, 404, "Member not found", "That is not a user ID.", ctx.viewer);
            const [member, records, trust, overview, ecoConfig, account] = await Promise.all([
                extras.member(ctx.guild.id, userId), extras.memberRecords(ctx.guild.id, userId),
                extras.trust.member(ctx.guild.id, userId).catch(() => null), extras.trust.overview(ctx.guild.id).catch(() => null),
                extras.economy.config(ctx.guild.id).catch(() => null), extras.economy.balance(ctx.guild.id, userId).catch(() => null),
            ]);
            if (!member)
                return fail(res, 404, "Member not found", "Discord has no user with that ID.", ctx.viewer);
            // The balance card shows when the economy is on, or when they still hold coins from when it was.
            const economy = ecoConfig && account && (ecoConfig.enabled || account.balance > 0 || account.bank > 0) ? { config: ecoConfig, balance: account.balance, streak: account.dailyStreak, bank: account.bank } : undefined;
            send(res, (0, members_1.renderMember)(deps.site, ctx, { member, records, noticeCode: noticeParam(req), trust: overview ? { result: trust, config: overview.config } : undefined, economy }));
        }
        catch (err) {
            next(err);
        }
    });
    router.post("/:guildId/members/:userId/action", ...guildPost, async (req, res, next) => {
        try {
            const ctx = locals(res);
            const userId = String(req.params.userId);
            if (!(0, permissions_1.isSnowflake)(userId))
                return fail(res, 404, "Member not found", "That is not a user ID.", ctx.viewer);
            const body = (req.body ?? {});
            const member = await extras.member(ctx.guild.id, userId);
            if (!member)
                return fail(res, 404, "Member not found", "Discord has no user with that ID.", ctx.viewer);
            const again = async (status, errors) => send(res, (0, members_1.renderMember)(deps.site, ctx, { member, records: await extras.memberRecords(ctx.guild.id, userId), noticeCode: null, errors, values: { action: String(body.action ?? ""), reason: String(body.reason ?? ""), minutes: String(body.minutes ?? "") } }), status);
            const parsed = (0, extrasValidation_1.parseMemberAction)(body);
            if (!parsed.ok)
                return again(400, parsed.errors);
            const input = parsed.value;
            // The same permission the slash command needs, checked live.
            const missing = await missingPermission(ctx, extras_1.ACTION_PERMISSION[input.action]);
            if (missing)
                return again(403, { action: `This needs ${missing} in this server, the same as the slash command. Nothing was done.` });
            const refusal = (0, extras_1.memberActionRefusal)({ action: input.action, viewerId: ctx.viewer.userId, ownerId: ctx.roleLimit?.ownerId ?? null, viewerTop: ctx.roleLimit?.topPosition ?? null, member });
            if (refusal)
                return again(403, { action: `${refusal} Nothing was done.` });
            const result = await extras.memberAction(ctx.guild.id, userId, input, actorOf(ctx));
            await logAudit(ctx, `member.${input.action}`, userId, `${input.action}${input.action === "timeout" ? ` ${input.minutes}m` : ""}: ${input.reason.slice(0, 120)}${result.ok ? (result.caseId ? ` (case ${result.caseId})` : "") : " [refused by Discord]"}`);
            res.redirect(303, `/dashboard/${ctx.guild.id}/members/${userId}?notice=${result.ok ? "member-done" : "member-failed"}`);
        }
        catch (err) {
            next(err);
        }
    });
    router.get("/:guildId/search", ...guildGet, async (req, res, next) => {
        try {
            const ctx = locals(res);
            const q = (0, extrasValidation_1.searchQuery)(req.query);
            const base = `/dashboard/${ctx.guild.id}`;
            const hits = [];
            if (q) {
                const needle = q.toLowerCase();
                for (const group of layout_1.MODULE_NAV)
                    for (const item of group.items) {
                        if (item.label.toLowerCase().includes(needle))
                            hits.push({ kind: "page", label: item.label, detail: group.group, href: `${base}${item.href}` });
                    }
                const [members, cases] = await Promise.all([
                    extras.searchMembers(ctx.guild.id, q, 8).catch(() => []),
                    extras.searchCases(ctx.guild.id, q).catch(() => []),
                ]);
                for (const m of members)
                    hits.push({ kind: "member", label: m.name, detail: m.id, href: `${base}/members/${m.id}` });
                if ((0, permissions_1.isSnowflake)(q) && !members.some(m => m.id === q))
                    hits.push({ kind: "member", label: `Member ${q}`, detail: "open by ID (also works for people who left)", href: `${base}/members/${q}` });
                for (const c of cases)
                    hits.push({ kind: "case", label: `${c.action} · ${c.reason.slice(0, 80) || "no reason"}`, detail: `${c.createdAt.toISOString().slice(0, 10)} · member ${c.userId}${c.revoked ? " · revoked" : ""}`, href: `${base}/cases/${c.id}` });
            }
            send(res, (0, members_1.renderSearch)(deps.site, ctx, { q, hits }));
        }
        catch (err) {
            next(err);
        }
    });
}
