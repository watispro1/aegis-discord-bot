"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.explainHierarchyRefusal = explainHierarchyRefusal;
exports.hierarchyRefusalText = hierarchyRefusalText;
function roleLabel(role) {
    return role.name === "@everyone" ? "@everyone (no roles)" : `**@${role.name.slice(0, 80)}**`;
}
/** The explanation for a refusal. Pure. */
function explainHierarchyRefusal(input) {
    const { action, who, targetName } = input;
    const subject = who === "you" ? "You can't" : "I can't";
    if (input.actorId === input.targetId)
        return who === "you" ? `❌ You can't ${action} yourself.` : `❌ I can't ${action} myself.`;
    if (input.targetId === input.ownerId)
        return `❌ ${subject} ${action} **${targetName}**: they own this server, and Discord lets nobody act on the owner.`;
    if (!input.actorTop || !input.targetTop) {
        return `❌ ${subject} ${action} **${targetName}** right now: I couldn't load ${!input.targetTop ? "their" : who === "you" ? "your" : "my"} roles to compare. Try again in a moment.`;
    }
    const same = input.actorTop.position === input.targetTop.position;
    const where = same
        ? `their highest role is the same as ${who === "you" ? "yours" : "mine"}, ${roleLabel(input.targetTop)}`
        : `their highest role ${roleLabel(input.targetTop)} is above ${who === "you" ? "yours" : "mine"}, ${roleLabel(input.actorTop)}`;
    const fix = who === "you"
        ? "A moderator with a higher role can do it, or an admin can move your role up in Server Settings → Roles."
        : `To let me, drag my role ${roleLabel(input.actorTop)} above ${roleLabel(input.targetTop)} in Server Settings → Roles.`;
    return `❌ ${subject} ${action} **${targetName}**: ${where}. ${fix}`;
}
/** Load the roles and explain. Never throws; falls back to a short message. */
async function hierarchyRefusalText(guild, who, actorId, targetId, action, targetName) {
    try {
        const [actor, target] = await Promise.all([
            guild.members.fetch(actorId).catch(() => null),
            guild.members.fetch(targetId).catch(() => null),
        ]);
        const top = (m) => (m ? { name: m.roles.highest.name, position: m.roles.highest.position } : null);
        return explainHierarchyRefusal({
            action, who, ownerId: guild.ownerId, actorId, targetId, targetName, actorTop: top(actor), targetTop: top(target),
        });
    }
    catch {
        return who === "you"
            ? `❌ You can't ${action} this member: they have a higher or equal role.`
            : `❌ I can't ${action} this member: they are above my highest role.`;
    }
}
