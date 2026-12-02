"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.premiumAvailable = premiumAvailable;
exports.premiumUpsell = premiumUpsell;
/**
 * What a server is told when it reaches a cap that Premium raises. Every
 * Premium gate goes through premiumLimit() in ./premium (the one isPremium
 * check); this module only words the reply, so the message is the same on
 * Discord and on the dashboard.
 */
const premium_1 = require("../config/premium");
const premiumAlpha_1 = require("../config/premiumAlpha");
const stripe_1 = require("../config/stripe");
/** Whether a free server can get Premium right now: by request during the alpha, or by subscribing once it is sold. */
function premiumAvailable() {
    return (0, premiumAlpha_1.isPremiumAlpha)() || (0, stripe_1.premiumOffered)();
}
/**
 * " Aegis Premium raises it to 1,000; see /premium." when `max` is below the
 * Premium cap and Premium can be had, else "". Starts with a space so it can
 * follow a sentence.
 */
function premiumUpsell(key, max, available = premiumAvailable()) {
    const higher = premium_1.PREMIUM_LIMITS[key].premium;
    return available && max < higher ? ` Aegis Premium raises it to ${(0, premium_1.num)(higher)}; see /premium.` : "";
}
