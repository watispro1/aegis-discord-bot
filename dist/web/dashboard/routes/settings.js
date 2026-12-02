"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.registerSettingsRoutes = registerSettingsRoutes;
const audit_1 = require("../audit");
const validation_1 = require("../validation");
const moduleValidation_1 = require("../moduleValidation");
const views_1 = require("../views");
const settings_1 = require("../views/settings");
const automodChecks_1 = require("../../../services/automodChecks");
const automodTest_1 = require("../views/automodTest");
function registerSettingsRoutes(router, k) {
    const { deps, send, fail, actorOf, logAudit, noticeParam, validationContext, rolesFor, guildGet, guildPost, settingsPost } = k;
    /* Settings */
    // GET /:guildId/settings (every module) lives in routes/community.ts.
    function parseSection(section, body, vctx, current) {
        const wrap = (p, make) => (p.ok ? { ok: true, value: make(p.value) } : p);
        switch (section) {
            case "logging": {
                const base = (0, validation_1.parseLogging)(body, vctx);
                const errors = new validation_1.Errors();
                const logChannels = (0, moduleValidation_1.parseLogChannels)(body, vctx, validation_1.LOG_CATEGORY_LABELS.map(([k]) => k), errors);
                if (!base.ok || !errors.empty)
                    return { ok: false, errors: { ...(base.ok ? {} : base.errors), ...errors.map } };
                return { ok: true, value: { section, value: { ...base.value, logChannels } } };
            }
            case "escalation": return wrap((0, validation_1.parseEscalation)(body), value => ({ section, value }));
            case "automod": return wrap((0, validation_1.parseAutomod)(body, vctx, current.automod), value => ({ section, value }));
            case "welcome": {
                const base = (0, validation_1.parseWelcome)(body, vctx, { welcomeRoleId: current.guild.welcomeRoleId });
                const errors = new validation_1.Errors();
                const welcomeEmbed = (0, moduleValidation_1.parseWelcomeEmbed)(body, errors);
                if (!base.ok || !errors.empty)
                    return { ok: false, errors: { ...(base.ok ? {} : base.errors), ...errors.map } };
                return { ok: true, value: { section, value: { ...base.value, welcomeEmbed } } };
            }
            case "goodbye": return wrap((0, moduleValidation_1.parseGoodbye)(body, vctx), value => ({ section, value }));
            case "tickets": return wrap((0, validation_1.parseTickets)(body, vctx), value => ({ section, value }));
            case "verification": return wrap((0, validation_1.parseVerification)(body, vctx, { verifiedRoleId: current.verification?.verifiedRoleId ?? null }), value => ({ section, value }));
            case "starboard": return wrap((0, validation_1.parseStarboard)(body, vctx, current.starboard), value => ({ section, value }));
        }
    }
    router.get("/:guildId/settings/:section", ...guildGet, async (req, res, next) => {
        try {
            const { ctx } = res.locals.dash;
            const section = req.params.section;
            if (!(0, validation_1.isSettingsSection)(section))
                return fail(res, 404, "No such settings page", "Pick a section from the settings menu.", ctx.viewer);
            const snapshot = await deps.data.loadSettings(ctx.guild.id);
            // Top posts are a read-only extra: a failed read leaves the settings form working.
            const top = section === "starboard" && deps.data.topStarboard
                ? await deps.data.topStarboard(ctx.guild.id).catch(() => null)
                : null;
            const native = section === "automod" && deps.discordAutomod ? await deps.discordAutomod.card(ctx.guild.id).catch(() => null) : null;
            send(res, (0, views_1.renderSettings)(deps.site, ctx, section, snapshot, { values: (0, views_1.settingsValues)(section, snapshot), errors: {} }, deps.bot.textChannels(ctx.guild.id), rolesFor(ctx), noticeParam(req), deps.bot.hiddenChannelIds(ctx.guild.id), null, null, top ? { entries: top, starboardChannelId: snapshot.starboard.channelId, emoji: snapshot.starboard.emoji } : null, native));
        }
        catch (err) {
            next(err);
        }
    });
    // Test a message against the saved automod rules. Read-only: nothing is saved, posted or logged.
    router.post("/:guildId/settings/automod/test", ...settingsPost, async (req, res, next) => {
        try {
            const { ctx } = res.locals.dash;
            const raw = (req.body ?? {}).content;
            const content = typeof raw === "string" ? raw.replace(/\r\n/g, "\n") : "";
            const error = !content.trim() ? "Type a message to test." : content.length > automodTest_1.AUTOMOD_TEST_MAX ? `Keep it to ${automodTest_1.AUTOMOD_TEST_MAX} characters, Discord's message limit.` : undefined;
            const snapshot = await deps.data.loadSettings(ctx.guild.id);
            send(res, (0, views_1.renderSettings)(deps.site, ctx, "automod", snapshot, { values: (0, views_1.settingsValues)("automod", snapshot), errors: {} }, deps.bot.textChannels(ctx.guild.id), rolesFor(ctx), null, deps.bot.hiddenChannelIds(ctx.guild.id), { content: content.slice(0, automodTest_1.AUTOMOD_TEST_MAX), result: error ? null : (0, automodChecks_1.previewAutomod)(snapshot.automod, content), error }), error ? 400 : 200);
        }
        catch (err) {
            next(err);
        }
    });
    // One rule's own exemptions. Only that rule's two lists are written; the rest of the config is untouched.
    router.post("/:guildId/settings/automod/exemptions", ...guildPost, async (req, res, next) => {
        try {
            const { ctx } = res.locals.dash;
            const body = (req.body ?? {});
            const before = await deps.data.loadSettings(ctx.guild.id);
            const rule = (0, validation_1.isExemptionRule)(body.rule) ? body.rule : null;
            const parsed = (0, validation_1.parseRuleExemptions)(body, validationContext(ctx), rule ? before.automod[rule] ?? {} : {});
            if (!parsed.ok) {
                // Show the rejected form with what was ticked, so nothing has to be picked again.
                const shown = rule ?? "words";
                const values = { roles: (0, validation_1.fieldValues)(body, "roles").join(","), channels: (0, validation_1.fieldValues)(body, "channels").join(",") };
                return send(res, (0, views_1.renderSettings)(deps.site, ctx, "automod", before, { values: (0, views_1.settingsValues)("automod", before), errors: {} }, deps.bot.textChannels(ctx.guild.id), rolesFor(ctx), null, deps.bot.hiddenChannelIds(ctx.guild.id), null, { rule: shown, values, errors: parsed.errors }), 400);
            }
            const { rule: saved, exemptRoleIds, exemptChannelIds } = parsed.value;
            await deps.data.saveSettings(ctx.guild.id, { section: "automodRule", value: parsed.value }, actorOf(ctx));
            const was = before.automod[saved] ?? {};
            const diff = (label, prev = [], next) => {
                const added = next.filter(id => !prev.includes(id));
                const removed = prev.filter(id => !next.includes(id));
                return [added.length ? `${label} added ${added.join(", ")}` : "", removed.length ? `${label} removed ${removed.join(", ")}` : ""].filter(Boolean);
            };
            const changes = [...diff("roles", was.exemptRoleIds, exemptRoleIds), ...diff("channels", was.exemptChannelIds, exemptChannelIds)];
            await logAudit(ctx, "settings.automod.exemptions", saved, `${validation_1.EXEMPTION_RULE_LABELS[saved]}: ${changes.join("; ") || "no change"}`);
            res.redirect(303, `/dashboard/${ctx.guild.id}/settings/automod?notice=saved#rx-${saved}`);
        }
        catch (err) {
            next(err);
        }
    });
    router.post("/:guildId/settings/:section", ...settingsPost, async (req, res, next) => {
        try {
            const { ctx } = res.locals.dash;
            const section = req.params.section;
            if (!(0, validation_1.isSettingsSection)(section))
                return fail(res, 404, "No such settings page", "Pick a section from the settings menu.", ctx.viewer);
            const before = await deps.data.loadSettings(ctx.guild.id);
            // The module header's switch posts only _toggle; expand it to the saved settings with the switch flipped.
            const body = (0, settings_1.toggleBody)(section, (req.body ?? {}), before);
            const parsed = parseSection(section, body, validationContext(ctx), before);
            if (!parsed.ok) {
                // Keep display-only values that are not form fields.
                const values = { ...(0, views_1.settingsValues)(section, before), ...(0, views_1.submittedValues)(body) };
                for (const [key, v] of Object.entries((0, views_1.settingsValues)(section, before))) {
                    if (typeof v === "boolean" && !(key in body))
                        values[key] = false;
                }
                for (const key of views_1.MULTI_FIELDS[section] ?? [])
                    if (!(key in body))
                        values[key] = "";
                return send(res, (0, views_1.renderSettings)(deps.site, ctx, section, before, { values, errors: parsed.errors }, deps.bot.textChannels(ctx.guild.id), rolesFor(ctx), null, deps.bot.hiddenChannelIds(ctx.guild.id)), 400);
            }
            const saved = await deps.data.saveSettings(ctx.guild.id, parsed.value, actorOf(ctx));
            if (saved) {
                const after = await deps.data.loadSettings(ctx.guild.id).catch(() => before);
                await logAudit(ctx, `settings.${section}`, null, (0, audit_1.describeChanges)((0, views_1.settingsValues)(section, before), (0, views_1.settingsValues)(section, after)));
            }
            res.redirect(303, `/dashboard/${ctx.guild.id}/settings/${section}?notice=${saved ? "saved" : "verification-missing"}`);
        }
        catch (err) {
            next(err);
        }
    });
}
