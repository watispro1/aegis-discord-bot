"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.IMPORT_FORM_LIMIT = void 0;
exports.registerInsightRoutes = registerInsightRoutes;
/** Analytics (/:guildId/analytics) and Modules & backup (/:guildId/tools[/modules|/export|/import]). */
const express_1 = __importDefault(require("express"));
const guildConfigNormalize_1 = require("../../../services/guildConfigNormalize");
const extrasValidation_1 = require("../extrasValidation");
const settingsTransfer_1 = require("../settingsTransfer");
const insights_1 = require("../views/insights");
/** Import bodies carry a whole settings file (a full word list URL-encodes to a few hundred KB). */
exports.IMPORT_FORM_LIMIT = "512kb";
function registerInsightRoutes(router, k) {
    const { deps, extras, send, logAudit, noticeParam, validationContext, guildGet, guildPost, postLimit, requireSession, requireCsrf, requireGuild } = k;
    const locals = (res) => res.locals.dash.ctx;
    const importForm = express_1.default.urlencoded({ extended: false, limit: exports.IMPORT_FORM_LIMIT, parameterLimit: 10 });
    const importPost = [postLimit, importForm, requireSession, requireCsrf, requireGuild];
    router.get("/:guildId/analytics", ...guildGet, async (req, res, next) => {
        try {
            const ctx = locals(res);
            const asked = Number(typeof req.query.days === "string" ? req.query.days : 30);
            const days = insights_1.ANALYTICS_RANGES.includes(asked) ? asked : 30;
            send(res, (0, insights_1.renderAnalytics)(deps.site, ctx, { days, data: await extras.analytics(ctx.guild.id, days) }));
        }
        catch (err) {
            next(err);
        }
    });
    const switchesOf = async (ctx) => (0, guildConfigNormalize_1.normalizeModuleSwitches)((await deps.data.loadSettings(ctx.guild.id)).guild.modules);
    router.get("/:guildId/tools", ...guildGet, async (req, res, next) => {
        try {
            const ctx = locals(res);
            send(res, (0, insights_1.renderTools)(deps.site, ctx, { switches: await switchesOf(ctx), noticeCode: noticeParam(req) }));
        }
        catch (err) {
            next(err);
        }
    });
    router.post("/:guildId/tools/modules", ...guildPost, async (req, res, next) => {
        try {
            const ctx = locals(res);
            const before = await switchesOf(ctx);
            const after = (0, extrasValidation_1.parseModuleSwitches)((req.body ?? {}));
            await extras.saveModuleSwitches(ctx.guild.id, after);
            const changed = guildConfigNormalize_1.MODULE_SWITCH_KEYS.filter(key => before[key] !== after[key]).map(key => `${key} ${after[key] ? "on" : "off"}`);
            await logAudit(ctx, "modules.save", null, changed.length ? changed.join(", ") : "no change");
            res.redirect(303, `/dashboard/${ctx.guild.id}/tools?notice=modules-saved`);
        }
        catch (err) {
            next(err);
        }
    });
    router.get("/:guildId/tools/export", ...guildGet, async (_req, res, next) => {
        try {
            const ctx = locals(res);
            const [snapshot, economy] = await Promise.all([
                deps.data.loadSettings(ctx.guild.id),
                extras.economy.config(ctx.guild.id),
            ]);
            const file = (0, settingsTransfer_1.exportSettings)(ctx.guild.id, ctx.guild.name, snapshot.guild, snapshot.automod, economy);
            await logAudit(ctx, "settings.export", null, "downloaded a settings export");
            res.setHeader("Content-Disposition", `attachment; filename="aegis-settings-${ctx.guild.id}.json"`);
            res.status(200).type("application/json").send(JSON.stringify(file, null, 2));
        }
        catch (err) {
            next(err);
        }
    });
    router.post("/:guildId/tools/import", ...importPost, async (req, res, next) => {
        try {
            const ctx = locals(res);
            const text = String(req.body?.json ?? "");
            const parsed = (0, settingsTransfer_1.parseSettingsImport)(text, validationContext(ctx));
            const switches = await switchesOf(ctx);
            if (!parsed.ok)
                return send(res, (0, insights_1.renderTools)(deps.site, ctx, { switches, noticeCode: null, importError: parsed.error, importText: text.slice(0, 200_000) }), 400);
            await extras.applySettingsImport(ctx.guild.id, parsed.update, parsed.automod, parsed.economy);
            await logAudit(ctx, "settings.import", null, `imported settings${parsed.warnings.length ? ` with ${parsed.warnings.length} adjustment(s)` : ""}`);
            if (!parsed.warnings.length)
                return res.redirect(303, `/dashboard/${ctx.guild.id}/tools?notice=import-done`);
            send(res, (0, insights_1.renderTools)(deps.site, ctx, { switches: (0, guildConfigNormalize_1.normalizeModuleSwitches)(parsed.update.modules), noticeCode: "import-done", importWarnings: parsed.warnings }));
        }
        catch (err) {
            next(err);
        }
    });
}
