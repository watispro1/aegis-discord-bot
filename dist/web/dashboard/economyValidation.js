"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ECONOMY_REASON_MAX = void 0;
exports.parseEconomySettings = parseEconomySettings;
exports.parseShopItemForm = parseShopItemForm;
exports.parseAdjustForm = parseAdjustForm;
/** Form parsing for the dashboard's Economy page. Same rules as the slash commands (economyLogic.ts). */
const economyLogic_1 = require("../../services/economyLogic");
const validation_1 = require("./validation");
const SNOWFLAKE = /^\d{17,20}$/;
exports.ECONOMY_REASON_MAX = 200;
const SETTING_KEYS = ["currencyName", "currencyEmoji", ...economyLogic_1.ECONOMY_NUMBER_KEYS];
/** Every setting on the form. Checkboxes read as off when not ticked; text and number fields can't be blank. */
function parseEconomySettings(body, saved) {
    const input = {};
    for (const key of economyLogic_1.ECONOMY_BOOLEAN_KEYS)
        input[key] = (0, validation_1.checkbox)(body, key);
    for (const key of SETTING_KEYS)
        input[key] = (0, validation_1.field)(body, key);
    // Blank number fields are an error here (the form always shows the saved value).
    const errors = {};
    for (const key of SETTING_KEYS)
        if (input[key] === "")
            errors[key] = "This can't be blank.";
    const r = (0, economyLogic_1.applyEconomySettings)(saved, input);
    if (!r.ok)
        Object.assign(errors, r.errors);
    if (Object.keys(errors).length || !r.ok)
        return { ok: false, errors: errors };
    return { ok: true, value: r.value };
}
/**
 * A shop item from the form. A role must be one Aegis can assign and below
 * the viewer's highest role (owner exempt), never @everyone: the same rule as
 * /shop add, and as the role picker shows.
 */
function parseShopItemForm(body, ctx, guildId) {
    const errors = {};
    const roleRaw = (0, validation_1.field)(body, "roleId");
    if (roleRaw) {
        const found = ctx.roles.get(roleRaw);
        if (roleRaw === guildId)
            errors.roleId = "@everyone can't be sold.";
        else if (!found)
            errors.roleId = "That role does not exist in this server. Pick one from the list.";
        else if (!found.assignable)
            errors.roleId = "Aegis can't hand out that role: it is at or above Aegis's highest role, or managed by an integration.";
        else if (found.aboveViewer)
            errors.roleId = validation_1.ROLE_ABOVE_VIEWER_ERROR;
        else if (found.dangerous)
            errors.roleId = "That role has staff permissions (like Administrator, Manage Roles or Ban Members), so it can't be sold.";
    }
    const v = (0, economyLogic_1.validateShopItem)({
        name: (0, validation_1.field)(body, "name"), description: (0, validation_1.field)(body, "description"), price: (0, validation_1.field)(body, "price"), roleId: roleRaw || null, stock: (0, validation_1.field)(body, "stock"),
        perUserLimit: (0, validation_1.field)(body, "perUserLimit"), roleDurationHours: (0, validation_1.field)(body, "roleDurationHours"), useToGrant: (0, validation_1.checkbox)(body, "useToGrant"),
        effect: (0, validation_1.field)(body, "effect"), effectHours: (0, validation_1.field)(body, "effectHours"), effectPercent: (0, validation_1.field)(body, "effectPercent"),
    });
    if (!v.ok)
        Object.assign(errors, v.errors);
    if (Object.keys(errors).length || !v.ok)
        return { ok: false, errors };
    return { ok: true, value: v.value };
}
function parseAdjustForm(body) {
    const errors = {};
    const userId = (0, validation_1.field)(body, "userId");
    if (!SNOWFLAKE.test(userId))
        errors.userId = "Enter the member's Discord user ID (17–20 digits).";
    const actionRaw = (0, validation_1.field)(body, "action");
    const action = actionRaw === "give" || actionRaw === "take" || actionRaw === "reset" ? actionRaw : null;
    if (!action)
        errors.action = "Pick give, take or reset.";
    let amount = 0;
    if (action !== "reset") {
        const parsed = (0, economyLogic_1.parseAmount)((0, validation_1.field)(body, "amount"));
        if (parsed === null)
            errors.amount = `Amount must be a whole number from 1 to ${economyLogic_1.MAX_BALANCE.toLocaleString("en-US")}.`;
        else
            amount = parsed;
    }
    const reason = (0, validation_1.field)(body, "reason").replace(/\s+/g, " ");
    if (reason.length > exports.ECONOMY_REASON_MAX)
        errors.reason = `Reason: at most ${exports.ECONOMY_REASON_MAX} characters.`;
    if (Object.keys(errors).length || !action)
        return { ok: false, errors };
    return { ok: true, value: { userId, action, amount, reason: reason || null } };
}
