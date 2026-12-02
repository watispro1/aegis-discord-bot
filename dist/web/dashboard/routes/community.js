"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.SUGGESTIONS_PER_PAGE = void 0;
exports.registerCommunityRoutes = registerCommunityRoutes;
const moduleValidation_1 = require("../moduleValidation");
const permissions_1 = require("../permissions");
const views_1 = require("../views");
const community_1 = require("../views/community");
const polls_1 = require("../views/polls");
const communityQuery_1 = require("../communityQuery");
const overview_1 = require("../views/overview");
exports.SUGGESTIONS_PER_PAGE = 20;
function registerCommunityRoutes(router, k) {
    const { deps, modules, send, fail, actorOf, logAudit, noticeParam, validationContext, requirePermission, guildGet, guildPost } = k;
    const locals = (res) => res.locals.dash.ctx;
    /* Settings (all modules) */
    router.get("/:guildId/settings", ...guildGet, async (_req, res, next) => {
        try {
            const ctx = locals(res);
            const id = ctx.guild.id;
            const soft = (p) => p.catch(() => null);
            const [data, snapshot, extras, panels] = await Promise.all([
                deps.data.overview(id), deps.data.loadSettings(id), soft(modules.overviewExtras(id)), soft(deps.data.listRolePanels(id)),
            ]);
            send(res, (0, community_1.renderGeneralSettings)(deps.site, ctx, {
                states: (0, overview_1.moduleStates)(id, data, { snapshot, extras, rolePanels: panels?.length ?? 0 }),
                missingBotPermissions: deps.bot.botMissingPermissions?.(id) ?? [],
                hiddenCount: deps.bot.hiddenChannelIds(id).size,
            }));
        }
        catch (err) {
            next(err);
        }
    });
    /* Giveaways */
    router.get("/:guildId/giveaways", ...guildGet, async (req, res, next) => {
        try {
            const ctx = locals(res);
            send(res, (0, community_1.renderGiveaways)(deps.site, ctx, { rows: await modules.listGiveaways(ctx.guild.id), channels: deps.bot.textChannels(ctx.guild.id), roles: deps.bot.roles(ctx.guild.id), noticeCode: noticeParam(req) }));
        }
        catch (err) {
            next(err);
        }
    });
    router.post("/:guildId/giveaways/:messageId/:action", ...guildPost, async (req, res, next) => {
        try {
            const ctx = locals(res);
            const messageId = String(req.params.messageId);
            const action = String(req.params.action);
            if (!(0, moduleValidation_1.isMessageId)(messageId) || (action !== "end" && action !== "reroll" && action !== "cancel"))
                return fail(res, 404, "Not found", "That giveaway does not exist.", ctx.viewer);
            const back = `/dashboard/${ctx.guild.id}/giveaways?notice=`;
            if (action === "cancel") {
                if (!(0, communityQuery_1.cancelConfirmed)((req.body ?? {})))
                    return res.redirect(303, `${back}gw-confirm`);
                const cancelled = await modules.cancelGiveaway(ctx.guild.id, messageId, actorOf(ctx));
                if (cancelled.ok)
                    await logAudit(ctx, "giveaway.cancel", messageId, "cancelled, no winners drawn");
                return res.redirect(303, `${back}${cancelled.ok ? "gw-cancelled" : "gw-failed"}`);
            }
            const result = action === "end"
                ? await modules.endGiveaway(ctx.guild.id, messageId, actorOf(ctx))
                : await modules.rerollGiveaway(ctx.guild.id, messageId, actorOf(ctx));
            if (result.ok)
                await logAudit(ctx, `giveaway.${action}`, messageId, action === "end" ? "ended early" : "rerolled");
            res.redirect(303, `/dashboard/${ctx.guild.id}/giveaways?notice=${result.ok ? (action === "end" ? "gw-ended" : "gw-rerolled") : "gw-failed"}`);
        }
        catch (err) {
            next(err);
        }
    });
    /* Polls (read-only) */
    router.get("/:guildId/polls", ...guildGet, async (_req, res, next) => {
        try {
            const ctx = locals(res);
            const id = ctx.guild.id;
            const channels = deps.bot.textChannels(id);
            const hidden = deps.bot.hiddenChannelIds(id);
            // Without a live access check, fall back to the channels Aegis can see.
            const viewerIds = deps.bot.viewerChannelIds ? await deps.bot.viewerChannelIds(id, ctx.viewer.userId) : null;
            const allowed = (0, communityQuery_1.pollChannelIds)(viewerIds ?? channels.map(c => c.id), hidden, viewerIds);
            const rows = (0, communityQuery_1.visiblePolls)(await modules.listPolls(id, communityQuery_1.POLLS_SHOWN, allowed), allowed);
            send(res, (0, polls_1.renderPolls)(deps.site, ctx, { rows, channels, hidden }));
        }
        catch (err) {
            next(err);
        }
    });
    /* Suggestions */
    async function suggestionsPage(ctx, query, noticeCode, state) {
        const { filter, page, q, sort } = (0, communityQuery_1.parseSuggestionQuery)(query);
        const [list, snapshot] = await Promise.all([
            modules.listSuggestions(ctx.guild.id, filter, page, exports.SUGGESTIONS_PER_PAGE, { q, sort }),
            deps.data.loadSettings(ctx.guild.id),
        ]);
        return (0, community_1.renderSuggestions)(deps.site, ctx, {
            ...list, page, perPage: exports.SUGGESTIONS_PER_PAGE, filter, q, sort,
            channelId: snapshot.guild.suggestionsChannelId,
            channels: deps.bot.textChannels(ctx.guild.id), hidden: deps.bot.hiddenChannelIds(ctx.guild.id),
            noticeCode, state,
        });
    }
    router.get("/:guildId/suggestions", ...guildGet, async (req, res, next) => {
        try {
            send(res, await suggestionsPage(locals(res), req.query, noticeParam(req)));
        }
        catch (err) {
            next(err);
        }
    });
    router.post("/:guildId/suggestions/channel", ...guildPost, async (req, res, next) => {
        try {
            const ctx = locals(res);
            const body = (req.body ?? {});
            const parsed = (0, moduleValidation_1.parseSuggestionChannel)(body, validationContext(ctx));
            if (!parsed.ok)
                return send(res, await suggestionsPage(ctx, {}, null, { values: (0, views_1.submittedValues)(body), errors: parsed.errors }), 400);
            await modules.saveModuleConfig(ctx.guild.id, parsed.value, actorOf(ctx));
            await logAudit(ctx, "module.suggestions", parsed.value.suggestionsChannelId, parsed.value.suggestionsChannelId ? `channel ${parsed.value.suggestionsChannelId}` : "turned off");
            res.redirect(303, `/dashboard/${ctx.guild.id}/suggestions?notice=saved`);
        }
        catch (err) {
            next(err);
        }
    });
    router.post("/:guildId/suggestions/:id/review", ...guildPost, async (req, res, next) => {
        try {
            const ctx = locals(res);
            const id = String(req.params.id);
            if (!(0, moduleValidation_1.isSuggestionId)(id))
                return fail(res, 404, "Not found", "That suggestion does not exist.", ctx.viewer);
            const parsed = (0, moduleValidation_1.parseSuggestionReview)((req.body ?? {}));
            if (!parsed.ok)
                return fail(res, 400, "Pick a decision", Object.values(parsed.errors)[0], ctx.viewer);
            const result = await modules.reviewSuggestion(ctx.guild.id, id, parsed.value.action, parsed.value.note, actorOf(ctx));
            if (result.ok)
                await logAudit(ctx, `suggestion.${parsed.value.action}`, id, parsed.value.note ? `note: ${parsed.value.note.slice(0, 80)}` : "no note");
            res.redirect(303, `/dashboard/${ctx.guild.id}/suggestions?notice=${result.ok ? "sg-reviewed" : "sg-failed"}`);
        }
        catch (err) {
            next(err);
        }
    });
    /* Ghost Watch (the viewer's own list) */
    router.get("/:guildId/watchlist", ...guildGet, async (req, res, next) => {
        try {
            const ctx = locals(res);
            send(res, (0, community_1.renderWatchlist)(deps.site, ctx, { rows: await modules.listWatches(ctx.guild.id, ctx.viewer.userId), noticeCode: noticeParam(req) }));
        }
        catch (err) {
            next(err);
        }
    });
    // Same permission as /watchlist.
    router.post("/:guildId/watchlist/:targetId/remove", ...guildPost, requirePermission("ModerateMembers"), async (req, res, next) => {
        try {
            const ctx = locals(res);
            const targetId = String(req.params.targetId);
            if (!(0, permissions_1.isSnowflake)(targetId))
                return fail(res, 404, "Not found", "That member is not on your list.", ctx.viewer);
            const ok = await modules.removeWatch(ctx.guild.id, targetId, ctx.viewer.userId);
            if (ok)
                await logAudit(ctx, "watchlist.remove", targetId, "removed from own Ghost Watch list");
            res.redirect(303, `/dashboard/${ctx.guild.id}/watchlist?notice=${ok ? "watch-removed" : "watch-missing"}`);
        }
        catch (err) {
            next(err);
        }
    });
}
