"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.announceReleaseSubcommand = void 0;
exports.announceReply = announceReply;
exports.handleAnnounceRelease = handleAnnounceRelease;
/**
 * /developer announce-release: post a release's notes to the release-notes
 * channel again, for when the startup post failed or was deleted. Owner-only
 * like the rest of /developer (checked in developer.ts).
 */
const discord_js_1 = require("discord.js");
const config_1 = require("../../../services/releaseAnnounce/config");
const discord_1 = require("../../../services/releaseAnnounce/discord");
const service_1 = require("../../../services/releaseAnnounce/service");
const announceReleaseSubcommand = (sub) => sub.setName("announce-release").setDescription("Post a release's notes to the release-notes channel again")
    .addStringOption(o => o.setName("version").setDescription("Version such as 3.16.0 (default: the running version)").setMaxLength(20));
exports.announceReleaseSubcommand = announceReleaseSubcommand;
/** The owner's reply for a result. Pure. */
function announceReply(result) {
    return `${result.status === "posted" ? "✅" : "⚠️"} ${result.detail}`;
}
async function handleAnnounceRelease(interaction) {
    await interaction.deferReply({ flags: discord_js_1.MessageFlags.Ephemeral });
    const config = (0, config_1.announceConfig)();
    const found = await (0, discord_1.resolveChannel)(interaction.client, config);
    if ("skip" in found) {
        await interaction.editReply({ content: `⚠️ Nothing posted: ${found.skip}.`, allowedMentions: { parse: [] } });
        return;
    }
    const result = await (0, service_1.announceManually)((0, discord_1.announceDeps)(interaction.client, found.channel, config), interaction.options.getString("version"));
    await interaction.editReply({ content: announceReply(result), allowedMentions: { parse: [] } });
}
