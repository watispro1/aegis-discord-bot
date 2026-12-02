"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.logger = exports.SECRET_ENV_KEYS = void 0;
exports.redactSecrets = redactSecrets;
exports.resolveLogFormat = resolveLogFormat;
exports.resolveLogLevel = resolveLogLevel;
exports.setupLogger = setupLogger;
exports.loggerSettings = loggerSettings;
exports.formatJsonLine = formatJsonLine;
const node_util_1 = require("node:util");
const LEVEL_RANK = { debug: 10, info: 20, warn: 30, error: 40 };
/** Environment variables whose values must never appear in a log line. */
exports.SECRET_ENV_KEYS = [
    "DISCORD_TOKEN",
    "DISCORD_CLIENT_SECRET",
    "DASHBOARD_SESSION_SECRET",
    "MONGO_URI",
    "TOPGG_TOKEN",
    "TOPGG_WEBHOOK_AUTH",
    "STRIPE_SECRET_KEY",
    "STRIPE_WEBHOOK_SECRET",
];
const PATTERNS = [
    // Credentials inside connection strings: mongodb+srv://user:pass@host
    [/\b([a-z][a-z0-9+.-]*:\/\/)[^\s:/@]+:[^\s@/]+@/gi, "$1[redacted]@"],
    // Discord bot tokens: <base64 id>.<timestamp>.<hmac>
    [/\b[MNO][A-Za-z\d_-]{23,27}\.[A-Za-z\d_-]{6}\.[A-Za-z\d_-]{27,40}\b/g, "[redacted-token]"],
    // Authorization headers
    [/\b(Bearer|Bot|Basic)\s+[A-Za-z0-9._~+/=-]{16,}/g, "$1 [redacted]"],
];
/**
 * Remove secrets from text bound for the log: configured secret values,
 * credentials in URLs, Discord tokens and Authorization header values.
 */
function redactSecrets(text, env = process.env) {
    let out = String(text);
    for (const key of exports.SECRET_ENV_KEYS) {
        const value = env[key]?.trim();
        // Short values would redact ordinary words; real secrets are long.
        if (value && value.length >= 8)
            out = out.split(value).join(`[redacted:${key}]`);
    }
    for (const [re, replacement] of PATTERNS)
        out = out.replace(re, replacement);
    return out;
}
/** LOG_FORMAT when set to json/pretty, else json in production and pretty elsewhere. */
function resolveLogFormat(env = process.env) {
    const v = env.LOG_FORMAT?.trim().toLowerCase();
    if (v === "json" || v === "pretty")
        return v;
    return env.NODE_ENV === "production" ? "json" : "pretty";
}
function resolveLogLevel(env = process.env) {
    const v = env.LOG_LEVEL?.trim().toLowerCase();
    return v === "debug" || v === "info" || v === "warn" || v === "error" ? v : "info";
}
let settings = { format: resolveLogFormat(), level: resolveLogLevel() };
/** Re-read LOG_FORMAT, LOG_LEVEL and NODE_ENV (call after .env is loaded). Returns the settings in force. */
function setupLogger(env = process.env) {
    settings = { format: resolveLogFormat(env), level: resolveLogLevel(env) };
    return settings;
}
function loggerSettings() {
    return { ...settings };
}
function inspectArg(a) {
    return typeof a === "string" ? a : (0, node_util_1.inspect)(a, { depth: 3, breakLength: Infinity });
}
function clean(args) {
    return args.map((a) => (typeof a === "string" ? redactSecrets(a) : a === undefined || a === null || typeof a === "number" || typeof a === "boolean" ? a : redactSecrets(inspectArg(a))));
}
/**
 * One JSON log line (no trailing newline). The first Error among `args` goes
 * to `err` (name, message, stack, code); other args are appended to `msg`.
 * Everything is redacted.
 */
function formatJsonLine(level, msg, args, fields = {}, now = new Date(), env = process.env) {
    const extra = [];
    let err;
    for (const a of args) {
        if (!err && a instanceof Error) {
            const code = a.code;
            err = {
                name: a.name,
                message: redactSecrets(a.message, env),
                ...(a.stack ? { stack: redactSecrets(a.stack, env) } : {}),
                ...(typeof code === "string" || typeof code === "number" ? { code } : {}),
            };
        }
        else if (a !== undefined) {
            extra.push(redactSecrets(inspectArg(a), env));
        }
    }
    const line = { time: now.toISOString(), level };
    for (const [k, v] of Object.entries(fields)) {
        if (v !== undefined && k !== "time" && k !== "level" && k !== "msg" && k !== "err")
            line[k] = typeof v === "string" ? redactSecrets(v, env) : v;
    }
    line.msg = redactSecrets([msg, ...extra].join(" ").trim(), env);
    if (err)
        line.err = err;
    return JSON.stringify(line);
}
const COLOR = { debug: "\x1b[90m", info: "\x1b[32m", warn: "\x1b[33m", error: "\x1b[31m" };
// The logger is the one place allowed to write to the console / stdio.
const SINK = {
    debug: (...a) => console.debug(...a),
    info: (...a) => console.log(...a),
    warn: (...a) => console.warn(...a),
    error: (...a) => console.error(...a),
};
function write(level, fields, msg, args) {
    // LOG_LEVEL is read live (as before), so it can be changed at runtime and in tests.
    if (LEVEL_RANK[level] < LEVEL_RANK[resolveLogLevel()])
        return;
    if (settings.format === "json") {
        const stream = level === "warn" || level === "error" ? process.stderr : process.stdout;
        stream.write(formatJsonLine(level, msg, args, fields) + "\n");
        return;
    }
    // Fields already in the message (e.g. "[AE-7KQ2XM] ...") are not repeated.
    const tag = Object.entries(fields).filter(([, v]) => v !== undefined && !msg.includes(String(v))).map(([k, v]) => `${k}=${v}`).join(" ");
    SINK[level](`\x1b[36m[${new Date().toISOString()}]\x1b[0m ${COLOR[level]}[${level.toUpperCase()}]\x1b[0m ${redactSecrets(msg)}${tag ? ` \x1b[90m(${redactSecrets(tag)})\x1b[0m` : ""}`, ...clean(args));
}
function makeLogger(fields) {
    return {
        info: (msg, ...args) => write("info", fields, msg, args),
        warn: (msg, ...args) => write("warn", fields, msg, args),
        error: (msg, ...args) => write("error", fields, msg, args),
        debug: (msg, ...args) => write("debug", fields, msg, args),
        child: (more) => makeLogger({ ...fields, ...more }),
    };
}
exports.logger = makeLogger({});
