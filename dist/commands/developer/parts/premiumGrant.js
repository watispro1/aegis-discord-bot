"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.premiumGrantSubcommand = premiumGrantSubcommand;
exports.premiumRevokeSubcommand = premiumRevokeSubcommand;
exports.premiumGrantReply = premiumGrantReply;
exports.handlePremiumGrant = handlePremiumGrant;
/**
 * /developer premium-grant and premium-revoke: bot owners hand out Premium
 * alpha access to a server that asked for it in the support server. The
 * caller (developer.ts) has already checked BOT_OWNER_IDS.
 */
const discord_js_1 = require("discord.js");
const premiumAlpha_1 = require("../../../config/premiumAlpha");
const premiumAlpha_2 = require("../../../services/premiumAlpha");
const logger_1 = require("../../../utils/logger");
function premiumGrantSubcommand(sub) {
    return sub
        .setName("premium-grant")
        .setDescription("Give a server Premium alpha access (bot owners only)")
        .addStringOption(o => o.setName("server").setDescription("Server ID").setRequired(true).setMinLength(17).setMaxLength(20))
        .addIntegerOption(o => o.setName("days").setDescription(`How long, in days (default ${premiumAlpha_1.DEFAULT_ALPHA_GRANT_DAYS})`).setMinValue(1).setMaxValue(premiumAlpha_1.MAX_ALPHA_GRANT_DAYS));
}
function premiumRevokeSubcommand(sub) {
    return sub
        .setName("premium-revoke")
        .setDescription("End a server's Premium alpha access now (bot owners only)")
        .addStringOption(o => o.setName("server").setDescription("Server ID").setRequired(true).setMinLength(17).setMaxLength(20));
}
/** The reply for a grant or revoke result. Pure. */
function premiumGrantReply(kind, guildId, r) {
    if (!r.ok) {
        return r.reason === "bad_guild" ? "That is not a server ID." : `Server \`${guildId}\` has no active alpha grant.`;
    }
    if (kind === "revoke")
        return `Premium alpha access for \`${guildId}\` has ended. Nothing the server made is deleted.`;
    const end = r.entitlement.cancelAt ?? r.entitlement.currentPeriodEnd;
    return `Premium alpha access is on for \`${guildId}\`${end ? ` until <t:${Math.floor(end.getTime() / 1000)}:D>` : ""}.`;
}
async function handlePremiumGrant(interaction, sub) {
    if (sub !== "premium-grant" && sub !== "premium-revoke")
        return false;
    const guildId = interaction.options.getString("server", true).trim();
    const kind = sub === "premium-grant" ? "grant" : "revoke";
    // Defer first: a slow database write would otherwise outlast Discord's 3-second reply window.
    await interaction.deferReply({ flags: discord_js_1.MessageFlags.Ephemeral });
    try {
        const result = kind === "grant"
            ? await (0, premiumAlpha_2.grantAlphaPremium)(guildId, interaction.user.id, (0, premiumAlpha_1.alphaGrantDays)(interaction.options.getInteger("days")))
            : await (0, premiumAlpha_2.revokeAlphaPremium)(guildId);
        if (result.ok)
            logger_1.logger.info(`Premium alpha ${kind} for guild ${guildId} by ${interaction.user.id}`);
        await interaction.editReply({ content: premiumGrantReply(kind, guildId, result), allowedMentions: { parse: [] } });
    }
    catch (err) {
        logger_1.logger.warn(`Premium alpha ${kind} failed for guild ${guildId}: ${err instanceof Error ? err.message : String(err)}`);
        await interaction.editReply({ content: "Couldn't save that right now. Check the database connection and try again." }).catch(() => null);
    }
    return true;
}
