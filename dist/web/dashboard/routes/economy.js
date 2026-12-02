"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.economySettingsSummary = economySettingsSummary;
exports.registerEconomyRoutes = registerEconomyRoutes;
const economyValidation_1 = require("../economyValidation");
const form_1 = require("../views/form");
const economy_1 = require("../views/economy");
const economyLogic_1 = require("../../../services/economyLogic");
const OBJECT_ID = /^[0-9a-f]{24}$/i;
/** "gamblingEnabled false→true, payTaxPercent 0→5" for the audit log; "no changes" when nothing moved. */
function economySettingsSummary(before, after) {
    const keys = [...economyLogic_1.ECONOMY_BOOLEAN_KEYS, "currencyName", "currencyEmoji", ...economyLogic_1.ECONOMY_NUMBER_KEYS];
    const changed = keys.filter(k => before[k] !== after[k]).map(k => `${k} ${String(before[k])}→${String(after[k])}`);
    return (changed.length ? changed.join(", ") : "no changes").slice(0, 500);
}
function itemAuditDetail(i) {
    return [
        i.roleId ? `, role ${i.roleId}${i.roleDurationHours ? ` for ${i.roleDurationHours}h` : ""}${i.useToGrant ? " on /use" : ""}` : "",
        i.stock === null ? "" : `, stock ${i.stock}`,
        i.perUserLimit === null ? "" : `, ${i.perUserLimit} per member`,
    ].join("");
}
function registerEconomyRoutes(router, k) {
    const { deps, extras, send, fail, logAudit, noticeParam, validationContext, rolesFor, guildGet, guildPost, adjustLimit } = k;
    const locals = (res) => res.locals.dash.ctx;
    const svc = () => extras.economy;
    const back = (res, ctx, code, hash = "") => res.redirect(303, `/dashboard/${ctx.guild.id}/economy?notice=${code}${hash}`);
    async function page(req, res, ctx, pageState, status = 200) {
        const guildId = ctx.guild.id;
        const raw = Number.parseInt(String(req.query.page ?? "1"), 10);
        const requested = Number.isFinite(raw) && raw >= 1 && raw <= 10_000 ? raw : 1;
        const [config, items, transactions, first] = await Promise.all([
            svc().config(guildId), svc().items(guildId), svc().recentTransactions(guildId, economy_1.ECONOMY_TX_LIMIT),
            svc().leaderboard(guildId, requested, economy_1.ECONOMY_LEADERBOARD_PAGE),
        ]);
        const pages = Math.max(1, Math.ceil(first.total / economy_1.ECONOMY_LEADERBOARD_PAGE));
        const pageNo = Math.min(requested, pages);
        const lb = pageNo === requested ? first : await svc().leaderboard(guildId, pageNo, economy_1.ECONOMY_LEADERBOARD_PAGE);
        send(res, (0, economy_1.renderEconomy)(deps.site, ctx, {
            config, items, transactions, roles: rolesFor(ctx), noticeCode: pageState ? null : noticeParam(req),
            leaderboard: { ...lb, page: pageNo }, pageState,
        }), status);
    }
    router.get("/:guildId/economy", ...guildGet, async (req, res, next) => {
        try {
            await page(req, res, locals(res));
        }
        catch (err) {
            next(err);
        }
    });
    router.post("/:guildId/economy/toggle", ...guildPost, async (req, res, next) => {
        try {
            const ctx = locals(res);
            const enabled = String(req.body?.enabled ?? "") === "on";
            await svc().updateConfig(ctx.guild.id, { enabled });
            await logAudit(ctx, "economy.toggle", null, enabled ? "turned the economy on" : "turned the economy off");
            back(res, ctx, enabled ? "economy-on" : "economy-off");
        }
        catch (err) {
            next(err);
        }
    });
    router.post("/:guildId/economy/settings", ...guildPost, async (req, res, next) => {
        try {
            const ctx = locals(res);
            const body = (req.body ?? {});
            const saved = await svc().config(ctx.guild.id);
            const parsed = (0, economyValidation_1.parseEconomySettings)(body, saved);
            if (!parsed.ok)
                return page(req, res, ctx, { form: "settings", state: { values: { ...(0, economy_1.economyValues)(saved), ...(0, form_1.submittedValues)(body) }, errors: parsed.errors } }, 400);
            const r = await svc().updateConfig(ctx.guild.id, parsed.value);
            if (!r.ok)
                return page(req, res, ctx, { form: "settings", state: { values: { ...(0, economy_1.economyValues)(saved), ...(0, form_1.submittedValues)(body) }, errors: r.errors } }, 400);
            const c = r.value;
            await logAudit(ctx, "economy.settings", null, economySettingsSummary(saved, c));
            back(res, ctx, "economy-saved");
        }
        catch (err) {
            next(err);
        }
    });
    router.post("/:guildId/economy/shop/add", ...guildPost, async (req, res, next) => {
        try {
            const ctx = locals(res);
            const body = (req.body ?? {});
            const again = (errors) => page(req, res, ctx, { form: "add", state: { values: { ...(0, economy_1.itemValues)(null), ...(0, form_1.submittedValues)(body) }, errors } }, 400);
            const parsed = (0, economyValidation_1.parseShopItemForm)(body, validationContext(ctx), ctx.guild.id);
            if (!parsed.ok)
                return again(parsed.errors);
            const r = await svc().addItem(ctx.guild.id, parsed.value);
            if (!r.ok)
                return again(r.errors);
            await logAudit(ctx, "economy.shop.add", r.value.id, `added "${r.value.name}" for ${r.value.price}${itemAuditDetail(r.value)}`);
            back(res, ctx, "economy-item-added", "#eco-shop-h");
        }
        catch (err) {
            next(err);
        }
    });
    router.post("/:guildId/economy/shop/:itemId/edit", ...guildPost, async (req, res, next) => {
        try {
            const ctx = locals(res);
            const id = String(req.params.itemId ?? "");
            const item = OBJECT_ID.test(id) ? await svc().item(ctx.guild.id, id) : null;
            if (!item)
                return fail(res, 404, "Item not found", "It may have been removed. Reload the Economy page.", ctx.viewer);
            const body = (req.body ?? {});
            const again = (errors) => page(req, res, ctx, { form: `edit:${item.id}`, state: { values: { ...(0, economy_1.itemValues)(item), ...(0, form_1.submittedValues)(body) }, errors } }, 400);
            const parsed = (0, economyValidation_1.parseShopItemForm)(body, validationContext(ctx), ctx.guild.id);
            if (!parsed.ok)
                return again(parsed.errors);
            const r = await svc().editItem(ctx.guild.id, item.id, parsed.value);
            if (!r.ok)
                return again(r.errors);
            await logAudit(ctx, "economy.shop.edit", item.id, `edited "${item.name}" → "${r.value.name}", ${r.value.price}${itemAuditDetail(r.value)}`);
            back(res, ctx, "economy-item-saved", "#eco-shop-h");
        }
        catch (err) {
            next(err);
        }
    });
    router.post("/:guildId/economy/shop/:itemId/remove", ...guildPost, async (req, res, next) => {
        try {
            const ctx = locals(res);
            const id = String(req.params.itemId ?? "");
            const removed = OBJECT_ID.test(id) ? await svc().removeItem(ctx.guild.id, id) : null;
            if (!removed)
                return back(res, ctx, "economy-item-missing", "#eco-shop-h");
            await logAudit(ctx, "economy.shop.remove", removed.id, `removed "${removed.name}"`);
            back(res, ctx, "economy-item-removed", "#eco-shop-h");
        }
        catch (err) {
            next(err);
        }
    });
    router.post("/:guildId/economy/adjust", adjustLimit, ...guildPost, async (req, res, next) => {
        try {
            const ctx = locals(res);
            const body = (req.body ?? {});
            const again = (errors, status = 400) => page(req, res, ctx, { form: "adjust", state: { values: { userId: "", action: "give", amount: "", reason: "", ...(0, form_1.submittedValues)(body) }, errors } }, status);
            const parsed = (0, economyValidation_1.parseAdjustForm)(body);
            if (!parsed.ok)
                return again(parsed.errors);
            const { userId, action, amount, reason } = parsed.value;
            const member = await extras.member(ctx.guild.id, userId).catch(() => null);
            if (!member)
                return again({ userId: "Discord has no user with that ID." });
            if (member.bot)
                return again({ userId: "Bots don't have balances." });
            const config = await svc().config(ctx.guild.id);
            const r = await svc().adjust(ctx.guild.id, userId, action, amount, ctx.viewer.userId, reason);
            if (!r.ok) {
                return again({ amount: r.reason === "insufficient"
                        ? `They only have ${(0, economyLogic_1.formatCoins)(config, r.balance)}. Nothing was changed.`
                        : r.reason === "invalid" ? "Enter a whole number of coins. Nothing was changed."
                            : `That would put them over the maximum balance. Nothing was changed.` }, r.reason === "invalid" ? 400 : 409);
            }
            await logAudit(ctx, `economy.${action}`, userId, `${action}${action === "reset" ? ` (was ${r.previous})` : ` ${amount}`} → ${r.balance}${reason ? `: ${reason.slice(0, 120)}` : ""}`);
            back(res, ctx, "economy-adjusted", "#eco-tx-h");
        }
        catch (err) {
            next(err);
        }
    });
}
