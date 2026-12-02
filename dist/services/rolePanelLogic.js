"use strict";
/**
 * Pure role-panel rules shared by the button and dropdown handlers.
 * Kept free of Discord/Mongo imports so they can be unit-tested directly.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.ROLE_PANEL_SELECT_PREFIX = void 0;
exports.normalizePanelStyle = normalizePanelStyle;
exports.normalizePanelMode = normalizePanelMode;
exports.rolePanelSelectCustomId = rolePanelSelectCustomId;
exports.parseRolePanelSelectCustomId = parseRolePanelSelectCustomId;
exports.planRoleChanges = planRoleChanges;
exports.meetsPanelRequirement = meetsPanelRequirement;
/** Custom-id prefix for dropdown panels. Must not start with `rolepanel_` (the button prefix). */
exports.ROLE_PANEL_SELECT_PREFIX = "rolepanelsel_";
function normalizePanelStyle(value) {
    return value === "dropdown" ? "dropdown" : "button";
}
function normalizePanelMode(value) {
    return value === "exclusive" ? "exclusive" : "multi";
}
function rolePanelSelectCustomId(panelId) {
    return `${exports.ROLE_PANEL_SELECT_PREFIX}${panelId}`;
}
function parseRolePanelSelectCustomId(customId) {
    if (!customId.startsWith(exports.ROLE_PANEL_SELECT_PREFIX))
        return null;
    const id = customId.slice(exports.ROLE_PANEL_SELECT_PREFIX.length);
    return id.length > 0 ? id : null;
}
/**
 * Work out which roles to add and remove when a member picks `picked` roles on a panel.
 *
 * - multi: each picked panel role is toggled (held → removed, not held → added).
 * - exclusive: only the first picked role counts. Picking a role you already hold removes it;
 *   picking a new one adds it and removes every other panel role you hold.
 *
 * Roles that are not part of the panel are ignored.
 */
function planRoleChanges(heldRoleIds, panelRoleIds, picked, mode) {
    const held = new Set(heldRoleIds);
    const panel = new Set(panelRoleIds);
    const valid = [...new Set(picked.filter(id => panel.has(id)))];
    if (valid.length === 0)
        return { add: [], remove: [] };
    if (mode === "exclusive") {
        const choice = valid[0];
        if (held.has(choice))
            return { add: [], remove: [choice] };
        const remove = panelRoleIds.filter(id => id !== choice && held.has(id));
        return { add: [choice], remove };
    }
    const add = [];
    const remove = [];
    for (const id of valid) {
        if (held.has(id))
            remove.push(id);
        else
            add.push(id);
    }
    return { add, remove };
}
/** A panel with no required role is open to everyone; otherwise the member must hold it. */
function meetsPanelRequirement(heldRoleIds, requiredRoleId) {
    if (!requiredRoleId)
        return true;
    for (const id of heldRoleIds)
        if (id === requiredRoleId)
            return true;
    return false;
}
