"use strict";
/**
 * Pure verification helpers: math captcha and pending-answer store, plus the
 * auto-kick task payload. Kept free of Discord/Mongo imports for unit tests.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.CaptchaStore = exports.CAPTCHA_MAX_ATTEMPTS = exports.CAPTCHA_TTL_MS = exports.MAX_KICK_UNVERIFIED_MINUTES = void 0;
exports.generateMathCaptcha = generateMathCaptcha;
exports.checkCaptchaAnswer = checkCaptchaAnswer;
exports.normalizeKickMinutes = normalizeKickMinutes;
exports.encodeVerifyKick = encodeVerifyKick;
exports.decodeVerifyKick = decodeVerifyKick;
exports.MAX_KICK_UNVERIFIED_MINUTES = 7 * 24 * 60;
exports.CAPTCHA_TTL_MS = 5 * 60_000;
exports.CAPTCHA_MAX_ATTEMPTS = 3;
/** A small addition, subtraction or multiplication problem with a non-negative answer. */
function generateMathCaptcha(random = Math.random) {
    const pick = (min, max) => min + Math.floor(random() * (max - min + 1));
    const op = pick(0, 2);
    if (op === 0) {
        const a = pick(2, 20), b = pick(2, 20);
        return { question: `${a} + ${b}`, answer: a + b };
    }
    if (op === 1) {
        const a = pick(5, 25), b = pick(1, a);
        return { question: `${a} - ${b}`, answer: a - b };
    }
    const a = pick(2, 9), b = pick(2, 9);
    return { question: `${a} × ${b}`, answer: a * b };
}
/** Accept surrounding whitespace only; anything that is not a whole number is wrong. */
function checkCaptchaAnswer(input, answer) {
    const trimmed = input.trim();
    if (!/^-?\d{1,6}$/.test(trimmed))
        return false;
    return Number(trimmed) === answer;
}
/**
 * In-memory store of issued captchas keyed by guild+user. Answers never leave the
 * process (the modal custom id carries no answer). Entries expire after `ttlMs`.
 */
class CaptchaStore {
    ttlMs;
    maxAttempts;
    entries = new Map();
    constructor(ttlMs = exports.CAPTCHA_TTL_MS, maxAttempts = exports.CAPTCHA_MAX_ATTEMPTS) {
        this.ttlMs = ttlMs;
        this.maxAttempts = maxAttempts;
    }
    key(guildId, userId) {
        return `${guildId}:${userId}`;
    }
    issue(guildId, userId, answer, now = Date.now()) {
        this.sweep(now);
        this.entries.set(this.key(guildId, userId), { answer, expiresAt: now + this.ttlMs, attempts: 0 });
    }
    check(guildId, userId, input, now = Date.now()) {
        const key = this.key(guildId, userId);
        const entry = this.entries.get(key);
        if (!entry || entry.expiresAt <= now) {
            this.entries.delete(key);
            return "expired";
        }
        if (checkCaptchaAnswer(input, entry.answer)) {
            this.entries.delete(key);
            return "ok";
        }
        entry.attempts++;
        if (entry.attempts >= this.maxAttempts) {
            this.entries.delete(key);
            return "locked";
        }
        return "wrong";
    }
    sweep(now = Date.now()) {
        for (const [k, v] of this.entries)
            if (v.expiresAt <= now)
                this.entries.delete(k);
    }
    get size() {
        return this.entries.size;
    }
}
exports.CaptchaStore = CaptchaStore;
/** Clamp the auto-kick delay to whole minutes in [0, 7 days]; 0 means off. */
function normalizeKickMinutes(value) {
    if (typeof value !== "number" || !Number.isFinite(value))
        return 0;
    return Math.max(0, Math.min(exports.MAX_KICK_UNVERIFIED_MINUTES, Math.floor(value)));
}
function encodeVerifyKick(payload) {
    return JSON.stringify(payload);
}
function decodeVerifyKick(raw) {
    try {
        const o = JSON.parse(raw);
        if (o && typeof o === "object" && typeof o.userId === "string") {
            return { userId: o.userId };
        }
    }
    catch {
        // fall through
    }
    return null;
}
