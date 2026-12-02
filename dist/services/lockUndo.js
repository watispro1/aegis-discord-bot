"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.offerLockUndo = offerLockUndo;
/**
 * The 60-second Undo button on /lock channel and /lock unlock (one channel).
 * Captures the @everyone Send Messages overwrite before the change and puts it
 * back exactly (allow, deny or inherit), dropping any pending auto-unlock.
 */
const discord_js_1 = require("discord.js");
const channelLock_1 = require("./channelLock");
const logging_1 = require("./logging");
const safeText_1 = require("../utils/safeText");
const quickUndo_1 = require("../utils/quickUndo");
function offerLockUndo(interaction, channel, isLocking) {
    const guild = channel.guild;
    const previous = (0, quickUndo_1.everyoneSendState)(channel, guild.roles.everyone);
    const customId = (0, quickUndo_1.quickUndoId)(interaction.id);
    return {
        rows: [(0, quickUndo_1.quickUndoRow)(customId)],
        async attach(message) {
            (0, quickUndo_1.offerQuickUndo)(interaction, {
                message,
                customId,
                actionAtMs: Date.now(),
                undo: async (i) => {
                    if (!i.inCachedGuild() || !i.member.permissionsIn(channel.id).has(discord_js_1.PermissionFlagsBits.ManageChannels)) {
                        return { ok: false, message: `❌ You no longer have **Manage Channels** in <#${channel.id}>.` };
                    }
                    await channel.permissionOverwrites.edit(guild.roles.everyone, { SendMessages: previous }, { reason: (0, safeText_1.auditReason)(`Undo ${isLocking ? "lock" : "unlock"} by ${i.user.tag}`) });
                    await (0, channelLock_1.clearPendingUnlocks)(guild.id, channel.id);
                    const verb = isLocking ? "Lock" : "Unlock";
                    await (0, logging_1.sendGuildLog)(interaction.client, guild.id, {
                        title: `↩️ Channel ${verb} Undone`,
                        color: 0x99aab5,
                        description: `**Channel:** <#${channel.id}>\n**By:** ${i.user.tag}`,
                    }, "modActions");
                    const note = isLocking ? "" : " It stays locked until someone runs `/lock unlock`.";
                    return { ok: true, message: `↩️ ${verb} undone: <#${channel.id}> is back the way it was.${note}` };
                },
            });
        },
    };
}
