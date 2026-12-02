"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.DESCRIPTION_MAX = exports.ECONOMY_BETA_PREFIX = exports.ECONOMY_BETA_LABEL = void 0;
exports.betaDescription = betaDescription;
exports.betaFooterNote = betaFooterNote;
exports.betaNotice = betaNotice;
/**
 * The economy is in open beta: on by default in every server, free for
 * everyone, and labelled "Beta" wherever members meet it (command
 * descriptions, help, embeds, the dashboard and the features page).
 */
const links_1 = require("../config/links");
exports.ECONOMY_BETA_LABEL = "Beta";
/** Prefix for slash command and subcommand descriptions. */
exports.ECONOMY_BETA_PREFIX = "[Beta] ";
/** Discord's limit on a command or subcommand description. */
exports.DESCRIPTION_MAX = 100;
/** "[Beta] Claim your daily coins." Throws when the result is too long for Discord, so a bad description fails at startup and in tests. */
function betaDescription(text) {
    const out = text.startsWith(exports.ECONOMY_BETA_PREFIX) ? text : `${exports.ECONOMY_BETA_PREFIX}${text}`;
    if (out.length > exports.DESCRIPTION_MAX)
        throw new RangeError(`Economy description is ${out.length} characters (max ${exports.DESCRIPTION_MAX}): ${out}`);
    return out;
}
/** Footer line for economy result embeds. */
function betaFooterNote() {
    return "Economy Beta · report bugs in the support server";
}
/** One-paragraph explanation used by /help, the dashboard and the docs. */
function betaNotice() {
    return `The economy is in open beta: it is free, on by default, and open to every member. Balances may be reset if a bug forces it. Report anything odd in the support server: ${(0, links_1.supportServerUrl)()}`;
}
