"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createRolePanel = createRolePanel;
exports.applyRolePanelPick = applyRolePanelPick;
exports.toggleRoleFromPanel = toggleRoleFromPanel;
exports.describePanelChange = describePanelChange;
exports.getRolePanels = getRolePanels;
exports.deleteRolePanel = deleteRolePanel;
exports.repostRolePanel = repostRolePanel;
const deletedMessages_1 = require("./deletedMessages");
const discord_js_1 = require("discord.js");
const mongo_1 = require("../database/mongo");
const logger_1 = require("../utils/logger");
const logging_1 = require("./logging");
const rolePanelLogic_1 = require("./rolePanelLogic");
const channels_1 = require("../utils/channels");
async function createRolePanel(guild, channel, title, description, roles, options = {}) {
    try {
        const panelId = `panel-${crypto.randomUUID()}`;
        const panelStyle = (0, rolePanelLogic_1.normalizePanelStyle)(options.style);
        const mode = (0, rolePanelLogic_1.normalizePanelMode)(options.mode);
        const requiredRoleId = options.requiredRoleId ?? null;
        const shown = roles.slice(0, panelStyle === "dropdown" ? 25 : 5); // 5 buttons per row; 25 select options
        const footer = [
            panelStyle === "dropdown"
                ? (mode === "exclusive" ? "Pick one role from the menu. Picking it again removes it." : "Pick roles from the menu to toggle them.")
                : (mode === "exclusive" ? "Click a button to take that role; you can hold only one." : "Click a button below to toggle your roles."),
        ].join(" ");
        const embed = new discord_js_1.EmbedBuilder()
            .setTitle(title)
            .setColor(0x9B59B6)
            .setDescription(requiredRoleId ? `${description}\n\n🔒 Requires <@&${requiredRoleId}>.` : description)
            .setFooter({ text: footer });
        let components;
        if (panelStyle === "dropdown") {
            const menu = new discord_js_1.StringSelectMenuBuilder()
                .setCustomId((0, rolePanelLogic_1.rolePanelSelectCustomId)(panelId))
                .setPlaceholder(mode === "exclusive" ? "Choose a role…" : "Choose roles…")
                .setMinValues(1)
                .setMaxValues(mode === "exclusive" ? 1 : shown.length)
                .addOptions(shown.map(item => ({
                label: item.label.slice(0, 100),
                value: item.roleId,
                ...(item.emoji ? { emoji: item.emoji } : {}),
            })));
            components = [new discord_js_1.ActionRowBuilder().addComponents(menu)];
        }
        else {
            const row = new discord_js_1.ActionRowBuilder();
            for (const item of shown) {
                const btn = new discord_js_1.ButtonBuilder()
                    .setCustomId(`rolepanel_${panelId}_${item.roleId}`)
                    .setLabel(item.label)
                    .setStyle(item.style || discord_js_1.ButtonStyle.Primary);
                if (item.emoji) {
                    btn.setEmoji(item.emoji);
                }
                row.addComponents(btn);
            }
            components = [row];
        }
        const message = await channel.send({ embeds: [embed], components });
        const doc = await mongo_1.RolePanelModel.create({
            id: panelId,
            guildId: guild.id,
            channelId: channel.id,
            messageId: message.id,
            title,
            description,
            roles: shown,
            panelStyle,
            mode,
            requiredRoleId,
        });
        await (0, logging_1.sendGuildLog)(guild.client, guild.id, {
            title: "🎭 Role Panel Created",
            color: 0x9B59B6,
            description: `Role panel **${title}** created in <#${channel.id}>.`,
        }, "modActions");
        return doc.toObject();
    }
    catch (err) {
        logger_1.logger.error("Failed to create role panel:", err);
        return null;
    }
}
/**
 * Apply a member's pick on a panel (button click or dropdown selection), honouring the
 * panel's mode and required role. Throws with a user-facing message when it cannot.
 */
async function applyRolePanelPick(guild, member, panelId, messageId, pickedRoleIds) {
    const panel = await mongo_1.RolePanelModel.findOne({ id: panelId, guildId: guild.id, messageId }).lean();
    if (!panel)
        throw new Error("This role panel is no longer active.");
    const held = [...member.roles.cache.keys()];
    if (!(0, rolePanelLogic_1.meetsPanelRequirement)(held, panel.requiredRoleId)) {
        throw new Error(`You need the <@&${panel.requiredRoleId}> role to use this panel.`);
    }
    const panelRoleIds = panel.roles.map(r => r.roleId);
    const plan = (0, rolePanelLogic_1.planRoleChanges)(held, panelRoleIds, pickedRoleIds, (0, rolePanelLogic_1.normalizePanelMode)(panel.mode));
    if (plan.add.length === 0 && plan.remove.length === 0) {
        throw new Error("That role is not part of this panel.");
    }
    const resolve = async (roleId) => {
        const role = guild.roles.cache.get(roleId) ?? await guild.roles.fetch(roleId).catch(() => null);
        if (!role)
            throw new Error("Role no longer exists.");
        if (role.managed || !role.editable) {
            throw new Error("I cannot manage that role. Check my role position and permissions.");
        }
        return role;
    };
    const toAdd = await Promise.all(plan.add.map(resolve));
    const toRemove = await Promise.all(plan.remove.map(resolve));
    if (toRemove.length)
        await member.roles.remove(toRemove, "Role panel");
    if (toAdd.length)
        await member.roles.add(toAdd, "Role panel");
    return { added: toAdd.map(r => r.name), removed: toRemove.map(r => r.name) };
}
/** Button-panel toggle kept for callers of the original API. */
async function toggleRoleFromPanel(guild, member, roleId, panelId, messageId) {
    const res = await applyRolePanelPick(guild, member, panelId, messageId, [roleId]);
    const added = res.added.length > 0;
    return { added, roleName: added ? res.added[0] : res.removed[0] };
}
/** One-line summary of a panel change for the ephemeral reply. */
function describePanelChange(res) {
    const parts = [];
    if (res.added.length)
        parts.push(`✅ Granted ${res.added.map(n => `**${n}**`).join(", ")}.`);
    if (res.removed.length)
        parts.push(`🗑️ Removed ${res.removed.map(n => `**${n}**`).join(", ")}.`);
    return parts.join(" ") || "No changes.";
}
async function getRolePanels(guildId) {
    try {
        const docs = await mongo_1.RolePanelModel.find({ guildId }).sort({ createdAt: -1 }).limit(200);
        return docs.map(d => d.toObject());
    }
    catch {
        return [];
    }
}
async function deleteRolePanel(guild, id) {
    try {
        const doc = await mongo_1.RolePanelModel.findOne({ guildId: guild.id, id });
        if (!doc)
            return false;
        if (doc.channelId && doc.messageId) {
            const channel = (guild.channels.cache.get(doc.channelId) || (await guild.channels.fetch(doc.channelId).catch(() => null)));
            if (channel && !(0, channels_1.isObfuscatedChannel)(channel)) {
                const msg = await channel.messages.fetch(doc.messageId).catch(() => null);
                if (msg) {
                    (0, deletedMessages_1.markMessageDeletedByBot)(msg.id);
                    await msg.delete().catch(() => null);
                }
            }
        }
        const res = await mongo_1.RolePanelModel.deleteOne({ guildId: guild.id, id });
        return res.deletedCount > 0;
    }
    catch {
        return false;
    }
}
/**
 * Post a saved role panel again, in `channel` (which may be its current one).
 * The new message is created first, then the old panel and its message are
 * removed, so a failed send leaves the existing panel working. Used by the web
 * dashboard; the panel's roles, style, mode and requirement are unchanged.
 */
async function repostRolePanel(guild, id, channel) {
    const doc = await mongo_1.RolePanelModel.findOne({ guildId: guild.id, id }).lean().catch(() => null);
    if (!doc)
        return null;
    const roles = (doc.roles ?? []).map((r) => ({
        roleId: String(r.roleId),
        label: String(r.label),
        emoji: r.emoji ?? null,
        style: typeof r.style === "number" ? r.style : undefined,
    }));
    const created = await createRolePanel(guild, channel, doc.title, doc.description, roles, {
        style: (0, rolePanelLogic_1.normalizePanelStyle)(doc.panelStyle),
        mode: (0, rolePanelLogic_1.normalizePanelMode)(doc.mode),
        requiredRoleId: doc.requiredRoleId ?? null,
    });
    if (!created)
        return null;
    await deleteRolePanel(guild, id);
    return created;
}
