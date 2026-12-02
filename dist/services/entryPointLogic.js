"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.KeyedCooldown = exports.ENTRY_MENTIONS = exports.DM_FIRST_SEEN_MS = exports.WELCOME_REPEAT_DAYS = exports.ENTRY_HELP_COOLDOWN_MS = void 0;
exports.normalizeTrigger = normalizeTrigger;
exports.isMentionHelp = isMentionHelp;
exports.isTextHelpTrigger = isTextHelpTrigger;
exports.isGuildHelpTrigger = isGuildHelpTrigger;
exports.dmEntryKind = dmEntryKind;
exports.shouldDmHelp = shouldDmHelp;
exports.canPostHelp = canPostHelp;
exports.canReplyTo = canReplyTo;
exports.pickWelcomeChannel = pickWelcomeChannel;
exports.joinWelcomeEnabled = joinWelcomeEnabled;
/**
 * Entry points for people who have never used Aegis: a bare @mention, a few
 * typed "help" words, a first DM, and a one-time welcome when Aegis joins a
 * server. Pure rules only; the Discord side lives in entryPoint.ts.
 *
 * This is deliberately not a prefix-command system. Only the exact phrases
 * below are recognised, and they all answer with the same help card.
 */
const discord_js_1 = require("discord.js");
/** One help card per channel per 10 seconds, so a burst of pings gets one answer. */
exports.ENTRY_HELP_COOLDOWN_MS = 10_000;
/** A server that removes and re-adds Aegis within this window is not welcomed again. */
exports.WELCOME_REPEAT_DAYS = 30;
/** How long a DM sender counts as "seen" for the first-DM help card. */
exports.DM_FIRST_SEEN_MS = 24 * 60 * 60 * 1000;
/** Never ping anyone, and never ping the author through the reply either. */
exports.ENTRY_MENTIONS = { parse: [], users: [], roles: [], repliedUser: false };
const TEXT_TRIGGERS = new Set(["a!help", "!help", "aegis help"]);
const DM_HELP_WORDS = new Set(["help", "/help", "!help", "a!help", "aegis help"]);
const DM_GREETINGS = new Set(["hi", "hello", "hey"]);
/** Lower-case, trimmed, inner whitespace collapsed ("  Aegis   HELP " → "aegis help"). */
function normalizeTrigger(content) {
    return (content ?? "").trim().replace(/\s+/g, " ").toLowerCase();
}
function stripTrailingPunctuation(text) {
    return text.replace(/[!?.]+$/, "");
}
/**
 * True when the whole message is a mention of the bot, optionally followed by
 * "help": `<@id>`, `<@!id>`, or the bot's managed role (`<@&roleId>`, which is
 * what Discord inserts when someone picks the "Aegis" role from the @ menu).
 */
function isMentionHelp(content, botId, botRoleId) {
    const text = normalizeTrigger(content);
    if (!text || !/^\d{15,22}$/.test(botId))
        return false;
    const ids = [`<@${botId}>`, `<@!${botId}>`];
    if (botRoleId && /^\d{15,22}$/.test(botRoleId))
        ids.push(`<@&${botRoleId}>`);
    for (const id of ids) {
        if (!text.startsWith(id))
            continue;
        const rest = stripTrailingPunctuation(text.slice(id.length).trim());
        return rest === "" || rest === "help";
    }
    return false;
}
/** `a!help`, `!help` or `aegis help` as the whole message (any case). */
function isTextHelpTrigger(content) {
    return TEXT_TRIGGERS.has(normalizeTrigger(content));
}
/** Anything in a server that should get the help card. */
function isGuildHelpTrigger(content, botId, botRoleId) {
    return isMentionHelp(content, botId, botRoleId) || isTextHelpTrigger(content);
}
/** Whether a DM is a request for help, a bare greeting, or neither. */
function dmEntryKind(content) {
    const text = normalizeTrigger(content);
    if (DM_HELP_WORDS.has(text))
        return "help";
    if (DM_GREETINGS.has(stripTrailingPunctuation(text)))
        return "greeting";
    return null;
}
/**
 * Whether a DM gets the help card instead of going to ModMail. Explicit help
 * words always do. A bare "hi" does only when the member has no open ModMail
 * conversation: mid-conversation, "hi" is meant for the staff and is relayed.
 * A DM with attachments is never treated as a help request.
 */
function shouldDmHelp(o) {
    if (o.hasAttachments)
        return false;
    const kind = dmEntryKind(o.content);
    if (kind === "help")
        return true;
    return kind === "greeting" && !o.hasOpenTicket;
}
/** Can Aegis post the help card in this channel? Missing any of these → stay silent. */
function canPostHelp(permissions, isThread) {
    if (permissions == null)
        return false;
    const send = isThread ? discord_js_1.PermissionFlagsBits.SendMessagesInThreads : discord_js_1.PermissionFlagsBits.SendMessages;
    const needed = discord_js_1.PermissionFlagsBits.ViewChannel | discord_js_1.PermissionFlagsBits.EmbedLinks | send;
    return (permissions & needed) === needed;
}
/** A reply (message reference) also needs Read Message History; without it, post a plain message. */
function canReplyTo(permissions) {
    if (permissions == null)
        return false;
    return (permissions & discord_js_1.PermissionFlagsBits.ReadMessageHistory) === discord_js_1.PermissionFlagsBits.ReadMessageHistory;
}
/** Per-key cooldown: `take` returns true and starts the cooldown, or false while it is running. */
class KeyedCooldown {
    ms;
    maxKeys;
    until = new Map();
    constructor(ms, maxKeys = 10_000) {
        this.ms = ms;
        this.maxKeys = maxKeys;
    }
    take(key, now = Date.now()) {
        const expires = this.until.get(key);
        if (expires !== undefined && now < expires)
            return false;
        this.until.delete(key);
        this.until.set(key, now + this.ms);
        if (this.until.size > this.maxKeys) {
            // Keys are re-inserted on every take, so the first key is the oldest.
            const oldest = this.until.keys().next().value;
            if (oldest !== undefined)
                this.until.delete(oldest);
        }
        return true;
    }
    clear() {
        this.until.clear();
    }
}
exports.KeyedCooldown = KeyedCooldown;
/**
 * Where the one-time welcome goes: the server's system channel when Aegis can
 * post there, otherwise the highest text channel it can post in, else nowhere.
 */
function pickWelcomeChannel(system, others) {
    if (system?.canSend)
        return system.id;
    const usable = others.filter(c => c.canSend).sort((a, b) => a.position - b.position);
    return usable[0]?.id ?? null;
}
/** `JOIN_WELCOME=off` (or false/0/no) turns the join welcome off for self-hosters. */
function joinWelcomeEnabled(value = process.env.JOIN_WELCOME) {
    return !/^(off|false|0|no|disabled?)$/i.test((value ?? "").trim());
}
