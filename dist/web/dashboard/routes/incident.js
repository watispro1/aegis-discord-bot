"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.registerIncidentRoutes = registerIncidentRoutes;
const incidentLogic_1 = require("../../../services/incidentLogic");
const extrasValidation_1 = require("../extrasValidation");
const form_1 = require("../views/form");
const incident_1 = require("../views/incident");
const INCIDENT_ID = /^[0-9a-f-]{36}$/;
/** Multi-value fields come back as lists; the form shows them joined. */
function formValues(body) {
    const v = (0, form_1.submittedValues)(body);
    for (const key of ["slowmodeChannelIds", "lockChannelIds"]) {
        const raw = body[key];
        v[key] = Array.isArray(raw) ? raw.join(",") : typeof raw === "string" ? raw : "";
    }
    return v;
}
function registerIncidentRoutes(router, k) {
    const { deps, extras, send, fail, actorOf, logAudit, noticeParam, validationContext, guildGet, guildPost } = k;
    const locals = (res) => res.locals.dash.ctx;
    async function page(ctx, noticeCode, states = {}) {
        const id = ctx.guild.id;
        const [active, recent, snapshot] = await Promise.all([
            extras.incidents.active(id),
            extras.incidents.list(id, 10),
            deps.data.loadSettings(id).catch(() => null),
        ]);
        return (0, incident_1.renderIncident)(deps.site, ctx, {
            active, recent, config: (0, incidentLogic_1.normalizeIncidentConfig)(snapshot?.guild.incident),
            channels: deps.bot.textChannels(id), hidden: deps.bot.hiddenChannelIds(id),
            noticeCode, startState: states.start, settingsState: states.settings,
        });
    }
    router.get("/:guildId/incident", ...guildGet, async (req, res, next) => {
        try {
            send(res, await page(locals(res), noticeParam(req)));
        }
        catch (err) {
            next(err);
        }
    });
    router.get("/:guildId/incident/:id", ...guildGet, async (req, res, next) => {
        try {
            const ctx = locals(res);
            const id = String(req.params.id);
            const rec = INCIDENT_ID.test(id) ? await extras.incidents.get(ctx.guild.id, id) : null;
            if (!rec)
                return fail(res, 404, "Incident not found", "No incident with that ID exists in this server. Reports are kept for 90 days.", ctx.viewer);
            send(res, (0, incident_1.renderIncidentReport)(deps.site, ctx, rec));
        }
        catch (err) {
            next(err);
        }
    });
    router.post("/:guildId/incident/start", ...guildPost, async (req, res, next) => {
        try {
            const ctx = locals(res);
            const body = (req.body ?? {});
            const parsed = (0, extrasValidation_1.parseIncidentStart)(body, validationContext(ctx));
            if (!parsed.ok)
                return send(res, await page(ctx, null, { start: { values: formValues(body), errors: parsed.errors } }), 400);
            const result = await extras.incidents.start(ctx.guild.id, parsed.value.options, parsed.value.reason, actorOf(ctx));
            if (!result.ok)
                return res.redirect(303, `/dashboard/${ctx.guild.id}/incident?notice=${result.error === "busy" ? "incident-busy" : "incident-active"}`);
            await logAudit(ctx, "incident.start", result.incident.id, `slowmode ${parsed.value.options.slowmodeSeconds}s, lock ${parsed.value.options.lockMode}, gate ${parsed.value.options.joinGate}, ${parsed.value.options.durationMinutes} min: ${result.applied.length} channel(s) changed`);
            res.redirect(303, `/dashboard/${ctx.guild.id}/incident?notice=incident-started`);
        }
        catch (err) {
            next(err);
        }
    });
    router.post("/:guildId/incident/end", ...guildPost, async (req, res, next) => {
        try {
            const ctx = locals(res);
            const reason = String(req.body?.reason ?? "").trim().slice(0, 300) || "Ended from the dashboard";
            const result = await extras.incidents.end(ctx.guild.id, reason, actorOf(ctx));
            if (!result.ok)
                return res.redirect(303, `/dashboard/${ctx.guild.id}/incident?notice=${result.error === "busy" ? "incident-busy" : "incident-not-active"}`);
            await logAudit(ctx, "incident.end", result.incident.id, `restored ${result.restored} channel(s)${result.notes.length ? `, ${result.notes.length} note(s)` : ""}`);
            res.redirect(303, `/dashboard/${ctx.guild.id}/incident/${result.incident.id}?notice=incident-ended`);
        }
        catch (err) {
            next(err);
        }
    });
    router.post("/:guildId/incident/settings", ...guildPost, async (req, res, next) => {
        try {
            const ctx = locals(res);
            const body = (req.body ?? {});
            const parsed = (0, extrasValidation_1.parseIncidentSettings)(body, validationContext(ctx));
            if (!parsed.ok)
                return send(res, await page(ctx, null, { settings: { values: { ...(0, incident_1.incidentValues)((0, incidentLogic_1.normalizeIncidentConfig)(undefined).defaults), ...formValues(body) }, errors: parsed.errors } }), 400);
            await extras.saveIncidentConfig(ctx.guild.id, parsed.value);
            await logAudit(ctx, "incident.settings", null, `auto-trigger ${parsed.value.autoTrigger.enabled ? `on (${parsed.value.autoTrigger.joins} joins / ${parsed.value.autoTrigger.seconds}s)` : "off"}`);
            res.redirect(303, `/dashboard/${ctx.guild.id}/incident?notice=incident-saved`);
        }
        catch (err) {
            next(err);
        }
    });
}
