"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.QUICK_UNDO_MS = void 0;
exports.quickUndoId = quickUndoId;
exports.buildQuickUndoButton = buildQuickUndoButton;
exports.quickUndoRow = quickUndoRow;
exports.quickUndoVerdict = quickUndoVerdict;
exports.everyoneSendState = everyoneSendState;
exports.offerQuickUndo = offerQuickUndo;
/**
 * A cheap Undo button for quick channel and member tweaks (/lock, /slowmode,
 * /nickname). It is usable for 60 seconds and only by the moderator who ran
 * the command; the undo callback re-checks permissions before acting. Heavier
 * actions (/warn, /timeout, /ban) keep their own case-aware Undo in
 * services/moderationUndo.ts.
 */
const discord_js_1 = require("discord.js");
const collectorGuard_1 = require("./collectorGuard");
const logger_1 = require("./logger");
/** How long the quick Undo button stays usable. */
exports.QUICK_UNDO_MS = 60_000;
/** Custom ID scoped to one command run, so two replies never share a button. */
function quickUndoId(interactionId) {
    return `qundo_${interactionId}`;
}
function buildQuickUndoButton(customId, state = "ready") {
    const label = { ready: "Undo (60s)", done: "Undone", expired: "Undo expired", failed: "Undo failed" }[state];
    return new discord_js_1.ButtonBuilder()
        .setCustomId(customId)
        .setLabel(label)
        .setEmoji("↩️")
        .setStyle(state === "ready" ? discord_js_1.ButtonStyle.Secondary : state === "done" ? discord_js_1.ButtonStyle.Success : discord_js_1.ButtonStyle.Secondary)
        .setDisabled(state !== "ready");
}
function quickUndoRow(customId, state = "ready") {
    return new discord_js_1.ActionRowBuilder().addComponents(buildQuickUndoButton(customId, state));
}
/** Only the moderator who acted may undo, and only inside the window. */
function quickUndoVerdict(authorId, presserId, actionAtMs, nowMs, windowMs = exports.QUICK_UNDO_MS) {
    if (presserId !== authorId)
        return "not-author";
    const elapsed = nowMs - actionAtMs;
    return elapsed >= 0 && elapsed <= windowMs ? "ok" : "expired";
}
/** The @everyone Send Messages overwrite on a channel: true (allow), false (deny) or null (inherit). */
function everyoneSendState(channel, everyone) {
    if (!("permissionOverwrites" in channel))
        return null;
    const overwrite = channel.permissionOverwrites.cache.get(everyone.id);
    if (!overwrite)
        return null;
    if (overwrite.allow.has(discord_js_1.PermissionFlagsBits.SendMessages))
        return true;
    if (overwrite.deny.has(discord_js_1.PermissionFlagsBits.SendMessages))
        return false;
    return null;
}
/**
 * Listen for the Undo button for 60 seconds. Anyone else who presses it is
 * told privately that only the moderator who acted can undo.
 */
function offerQuickUndo(interaction, opts) {
    const others = () => opts.otherRows?.() ?? [];
    const collector = opts.message.createMessageComponentCollector({
        componentType: discord_js_1.ComponentType.Button,
        time: exports.QUICK_UNDO_MS,
        filter: (i) => i.customId === opts.customId,
    });
    collector.on("collect", (i) => (0, collectorGuard_1.guardCollect)("quick-undo", i, async () => {
        const verdict = quickUndoVerdict(interaction.user.id, i.user.id, opts.actionAtMs, Date.now());
        if (verdict === "not-author") {
            await i.reply({ content: `↩️ Only ${interaction.user.tag} can undo this.`, flags: discord_js_1.MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
            return;
        }
        if (verdict === "expired") {
            await i.reply({ content: "⌛ The undo window has closed. Run the command again to change it back.", flags: discord_js_1.MessageFlags.Ephemeral });
            return;
        }
        await i.deferUpdate();
        const result = await opts.undo(i).catch((err) => {
            logger_1.logger.warn(`Quick undo failed for ${opts.customId}`, err);
            return { ok: false, message: "❌ I couldn't undo that. Check my permissions and try the command again." };
        });
        if (result.ok)
            collector.stop("done");
        await interaction.editReply({ components: [...others(), quickUndoRow(opts.customId, result.ok ? "done" : "failed")] }).catch(() => null);
        await i.followUp({ content: result.message, flags: discord_js_1.MessageFlags.Ephemeral, allowedMentions: { parse: [] } }).catch(() => null);
    }));
    collector.on("end", async (_collected, reason) => {
        if (reason === "done")
            return;
        const rows = others();
        await interaction.editReply({ components: rows }).catch(() => null);
    });
}
