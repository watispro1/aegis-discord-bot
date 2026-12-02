"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.isLogCategoryOn = isLogCategoryOn;
/** Categories that stay off until a server turns them on (busy servers would flood the log). */
const OPT_IN_CATEGORIES = new Set(["voiceEvents"]);
/** Whether a category is on, given the saved toggles. Most default to on; opt-in ones default to off. */
function isLogCategoryOn(cats, key) {
    const saved = cats?.[key];
    return typeof saved === "boolean" ? saved : !OPT_IN_CATEGORIES.has(key);
}
