"use strict";
/**
 * Static facts about each dashboard module: the icon (same glyph as the
 * sidebar), a one-line description, the category it is grouped under on the
 * overview and the slash command it mirrors. Pure data, no
 * I/O, so views and tests can read it freely.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.READINESS_LABEL = exports.MODULE_META = exports.MODULE_CATEGORIES = void 0;
exports.moduleMeta = moduleMeta;
exports.moduleDocsHref = moduleDocsHref;
exports.MODULE_CATEGORIES = ["Moderation", "Community", "Automation"];
exports.MODULE_META = {
    incident: { icon: "⚠", category: "Moderation", description: "Lock the server down fast during a raid.", command: "/incident" },
    moderation: { icon: "⚖", category: "Moderation", description: "Escalate automatically as warnings add up.", command: "/warn" },
    automod: { icon: "⛨", category: "Moderation", description: "Filter spam, links, invites, caps and bad words.", command: "/automod" },
    logging: { icon: "≡", category: "Moderation", description: "Record moderation and server events in a channel.", command: "/config logging" },
    appeals: { icon: "✉", category: "Moderation", description: "Let members appeal bans and warnings.", command: "/appeal" },
    welcome: { icon: "☺", category: "Community", description: "Greet new members with a message and a role.", command: "/config welcome" },
    goodbye: { icon: "☺", category: "Community", description: "Post a note when someone leaves.", command: "/config goodbye" },
    verification: { icon: "✓", category: "Community", description: "Make new members verify before they can talk.", command: "/verify setup" },
    panels: { icon: "▦", category: "Community", description: "Self-assign role buttons and menus.", command: "/rolepanel" },
    tickets: { icon: "✎", category: "Community", description: "Private support threads with transcripts.", command: "/ticket setup" },
    starboard: { icon: "★", category: "Community", description: "Repost the server's most-starred messages.", command: "/starboard" },
    suggestions: { icon: "?", category: "Community", description: "Collect and review member suggestions.", command: "/suggest" },
    giveaways: { icon: "✦", category: "Community", description: "Run timed giveaways with automatic draws.", command: "/giveaway" },
    autoresponders: { icon: "↩", category: "Automation", description: "Reply automatically to trigger phrases.", command: "/autoresponder" },
    automations: { icon: "◷", category: "Automation", description: "Schedule one-off or repeating messages.", command: "/automation" },
};
const FALLBACK = { icon: "•", category: "Community", description: "" };
function moduleMeta(key) {
    return exports.MODULE_META[key] ?? FALLBACK;
}
/** The public command reference entry for a module (its root slash command), else the docs. */
function moduleDocsHref(key) {
    const root = moduleMeta(key).command?.replace(/^\//, "").split(" ")[0];
    return root ? `/commands#cmd-${root}` : "/docs";
}
exports.READINESS_LABEL = {
    ready: "Configured",
    setup: "Needs setup",
    problem: "Problem",
    off: "Not in use",
};
