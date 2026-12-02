"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ruleExemptionValues = ruleExemptionValues;
exports.ruleExemptionsPanel = ruleExemptionsPanel;
/**
 * Per-rule automod exemptions on the Automod settings page: one small form per
 * rule, each saving only that rule's role and channel lists. The same lists as
 * /automod exempt addrole|addchannel with rule:.
 */
const pages_1 = require("../../pages");
const validation_1 = require("../validation");
const layout_1 = require("./layout");
const form_1 = require("./form");
const parts_1 = require("./parts");
const moduleKit_1 = require("./moduleKit");
function ruleExemptionValues(config, rule) {
    return {
        roles: (config[rule].exemptRoleIds ?? []).join(","),
        channels: (config[rule].exemptChannelIds ?? []).join(","),
    };
}
/** Role picks for exemptions; roles the viewer can't change are labelled so the refusal is no surprise. */
function exemptRolePicks(roles) {
    return roles.map(r => ({ value: r.id, label: r.aboveViewer ? `@${r.name} (at or above your highest role)` : `@${r.name}`, group: null }));
}
function countLabel(config, rule) {
    const roles = config[rule].exemptRoleIds?.length ?? 0;
    const channels = config[rule].exemptChannelIds?.length ?? 0;
    if (!roles && !channels)
        return "none";
    const part = (n, noun) => (n ? `${n} ${noun}${n === 1 ? "" : "s"}` : "");
    return [part(roles, "role"), part(channels, "channel")].filter(Boolean).join(", ");
}
function ruleExemptionsPanel(ctx, config, roles, channels, hidden, state) {
    const action = `/dashboard/${(0, pages_1.escapeHtml)(ctx.guild.id)}/settings/automod/exemptions`;
    const forms = validation_1.EXEMPTION_RULES.map(rule => {
        const own = state?.rule === rule ? state : null;
        const f = new form_1.Form({ values: own?.values ?? ruleExemptionValues(config, rule), errors: own?.errors ?? {} }, `rx-${rule}-`);
        return `<details class="panel-card" id="rx-${rule}"${own ? " open" : ""}>
      <summary>${(0, pages_1.escapeHtml)(validation_1.EXEMPTION_RULE_LABELS[rule])} <span class="faint">(${(0, pages_1.escapeHtml)(countLabel(config, rule))})</span> ${countLabel(config, rule) === "none" ? (0, moduleKit_1.pill)("No exemptions", "off") : (0, moduleKit_1.pill)("Has exemptions", "info")}</summary>
      ${(0, parts_1.errorSummary)(own?.errors ?? {}, `f-rx-${rule}-`)}
      <form class="dash-form" method="post" action="${action}" novalidate data-track-changes>
        ${(0, layout_1.csrfField)(ctx.viewer)}
        <input type="hidden" name="rule" value="${rule}">
        ${f.multi("roles", "Roles this rule skips", exemptRolePicks(roles), `Up to ${validation_1.RULE_EXEMPTIONS_MAX}. You can only change roles below your highest role.`)}
        ${f.multi("channels", "Channels where this rule is off", (0, form_1.channelPicks)(channels, hidden, f.str("channels")), `Up to ${validation_1.RULE_EXEMPTIONS_MAX}. Threads follow their parent channel.`)}
        <button class="btn" type="submit" data-save-button>Save ${(0, pages_1.escapeHtml)(validation_1.EXEMPTION_RULE_LABELS[rule].toLowerCase())} exemptions</button>
      </form>
    </details>`;
    }).join("");
    const withAny = validation_1.EXEMPTION_RULES.filter(rule => countLabel(config, rule) !== "none").length;
    return `<section aria-labelledby="rx-h">
    <h2 class="section-title" id="rx-h">Per-rule exemptions <span class="faint">${withAny} of ${validation_1.EXEMPTION_RULES.length} rules have some</span></h2>
    <p class="muted">Roles and channels one rule skips, on top of the exemptions above. Each rule saves on its own; the main form above keeps these lists. Open a rule to change it; untick everything and save to clear it.</p>
    ${forms}
  </section>`;
}
