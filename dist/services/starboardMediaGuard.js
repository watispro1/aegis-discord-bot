"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.starboardGuardMode = starboardGuardMode;
exports.cleanStarboardRepost = cleanStarboardRepost;
exports.cleanFlaggedOwnPost = cleanFlaggedOwnPost;
const configuration_1 = require("./configuration");
const mediaSafety_1 = require("./mediaSafety");
const mediaSafetyRepost_1 = require("./mediaSafetyRepost");
const starboard_1 = require("./starboard");
const logger_1 = require("../utils/logger");
/** The guard mode for a starboard channel in a guild, or null to post media as usual. */
async function starboardGuardMode(guildId, starboardChannel) {
    const cfg = await (0, configuration_1.getGuildConfig)(guildId);
    return (0, mediaSafety_1.guardModeFor)(cfg.mediaSafety, (0, mediaSafety_1.channelIsNsfw)(starboardChannel));
}
async function editOrDelete(post, edit, what) {
    try {
        await edit();
        return "edited";
    }
    catch (err) {
        logger_1.logger.warn(`Media safety: could not edit ${what} ${post.id}, deleting it instead:`, err);
        const gone = await post.delete().then(() => true, () => false);
        return gone ? "deleted" : "failed";
    }
}
/**
 * The source message's media is now flagged: rebuild the starboard post
 * without it, unless the post already leaves it out.
 */
async function cleanStarboardRepost(source, post, starCount, emoji, mode) {
    const urls = (0, starboard_1.flaggedSourceUrls)(source);
    if (!(0, mediaSafetyRepost_1.repostShowsMedia)(post.embeds.map(e => e.data), urls))
        return "unchanged";
    const rebuilt = (0, starboard_1.buildStarboardEmbed)(source, starCount, emoji, mode);
    return editOrDelete(post, () => post.edit({ embeds: rebuilt.embeds }), "starboard post");
}
/**
 * Discord flagged an embed on a post Aegis made: drop that embed's image and
 * thumbnail and say why. Returns "unchanged" when nothing on it is flagged.
 */
async function cleanFlaggedOwnPost(post) {
    const summary = (0, mediaSafety_1.summarizeFlaggedMedia)(post);
    const targets = summary.embeds.filter(i => post.embeds[i]?.image || post.embeds[i]?.thumbnail);
    if (!targets.length)
        return "unchanged";
    const embeds = post.embeds.map((e, i) => (targets.includes(i) ? (0, mediaSafetyRepost_1.stripEmbedMedia)({ ...e.data }, summary.reasons) : e.data));
    return editOrDelete(post, () => post.edit({ embeds }), "flagged post");
}
