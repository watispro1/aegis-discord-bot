"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.EnvValidationError = exports.ENV_SCHEMA = exports.BOT_OWNER_IDS = exports.DEFAULT_BOT_OWNER_ID = void 0;
exports.loadDotenv = loadDotenv;
exports.parseOwnerIds = parseOwnerIds;
exports.dashboardEnabled = dashboardEnabled;
exports.stripeSalesEnabled = stripeSalesEnabled;
exports.envProblems = envProblems;
exports.validateEnv = validateEnv;
/**
 * The bot's environment, declared in one place and checked once at startup.
 *
 * `validateEnv()` reads every variable in ENV_SCHEMA, collects *every* problem
 * (missing or malformed) and throws one EnvValidationError that lists them all,
 * so a bad deploy shows the whole list in one log line instead of failing one
 * variable per restart. It never exits the process: main()'s catch logs the
 * error and exits.
 *
 * Hand-rolled on purpose (no zod): the rules are few, and a schema library
 * would be a new runtime dependency for ~100 lines of checks.
 *
 * A `.env` file is loaded only outside production (NODE_ENV !== "production").
 * In production (the Docker image sets NODE_ENV=production) Fly secrets are the
 * only source, so a stray `.env` baked into an image can never override them.
 */
const dotenv = __importStar(require("dotenv"));
const stripe_1 = require("./stripe");
const config_1 = require("../web/dashboard/config");
const clientIp_1 = require("../web/clientIp");
/** Load `.env` into process.env unless NODE_ENV is production. Returns whether it was attempted. */
function loadDotenv(env = process.env) {
    if (env.NODE_ENV === "production")
        return false;
    dotenv.config({ quiet: true });
    return true;
}
loadDotenv();
/**
 * Used only when neither BOT_OWNER_IDS nor DISCORD_OWNER_ID is set, so an
 * existing deploy keeps its owner after upgrading. Documented in .env.example
 * and DEPLOYMENT.md; set BOT_OWNER_IDS to replace it.
 */
exports.DEFAULT_BOT_OWNER_ID = "1320058519642177668";
const SNOWFLAKE = /^\d{17,20}$/;
function clean(v) {
    return (v ?? "").trim();
}
function splitList(v) {
    return clean(v).split(",").map(s => s.trim()).filter(Boolean);
}
/**
 * Bot owner IDs (who may run /developer and /sync): BOT_OWNER_IDS (comma list)
 * plus the legacy single DISCORD_OWNER_ID. When both are empty, DEFAULT_BOT_OWNER_ID.
 * Entries that are not Discord IDs are ignored here; validateEnv() reports them.
 */
function parseOwnerIds(env = process.env) {
    const ids = [...splitList(env.BOT_OWNER_IDS), clean(env.DISCORD_OWNER_ID)].filter(id => SNOWFLAKE.test(id));
    return new Set(ids.length ? ids : [exports.DEFAULT_BOT_OWNER_ID]);
}
exports.BOT_OWNER_IDS = parseOwnerIds();
function isHttpUrl(v) {
    try {
        const u = new URL(v);
        return u.protocol === "https:" || u.protocol === "http:";
    }
    catch {
        return false;
    }
}
/** True when BOT_ENV (else NODE_ENV) says development or test; same rule AegisDB uses. */
function isDev(env) {
    const mode = env.BOT_ENV || env.NODE_ENV || "";
    return mode === "development" || mode === "test";
}
/** The web dashboard is opted into by setting its OAuth client secret. */
function dashboardEnabled(env) {
    return Boolean(clean(env.DISCORD_CLIENT_SECRET));
}
/**
 * Premium sales through Stripe are on only when web checkout is switched on in
 * code (WEB_CHECKOUT_ENABLED, false today: Premium is sold only through Discord)
 * and a checkout setting is present. Then a partial set is a misconfiguration.
 * With web checkout off, leftover STRIPE_* secrets are never fatal: they only
 * keep earlier Stripe subscribers' webhook and billing portal working.
 */
function stripeSalesEnabled(env, checkoutOn = (0, stripe_1.webCheckoutEnabled)()) {
    if (!checkoutOn)
        return false;
    return Boolean(clean(env.STRIPE_SECRET_KEY) || clean(env.STRIPE_PUBLISHABLE_KEY) || clean(env.STRIPE_PRICE_ID));
}
const oneOf = (...allowed) => (v) => allowed.includes(v.toLowerCase()) ? null : `must be one of ${allowed.join(", ")}`;
/** Every variable the bot validates at startup. Optional ones are checked only when set. */
exports.ENV_SCHEMA = [
    { name: "DISCORD_TOKEN", description: "bot token", required: true },
    { name: "DISCORD_APPLICATION_ID", description: "application (client) ID", required: true, check: v => (SNOWFLAKE.test(v) ? null : "must be a Discord ID") },
    { name: "MONGO_URI", description: "MongoDB connection string", required: true, check: v => (/^mongodb(\+srv)?:\/\//.test(v) ? null : "must start with mongodb:// or mongodb+srv://") },
    {
        name: "AEGIS_BACKEND_SECRET",
        description: "AegisDB shared secret (required outside development; AegisDB refuses to start without it)",
        required: env => !isDev(env),
    },
    {
        name: "DASHBOARD_SESSION_SECRET",
        description: "dashboard session secret (required when DISCORD_CLIENT_SECRET turns the dashboard on)",
        required: dashboardEnabled,
        check: v => (v.length >= config_1.MIN_SESSION_SECRET_LENGTH ? null : `must be at least ${config_1.MIN_SESSION_SECRET_LENGTH} characters`),
    },
    { name: "DASHBOARD_REDIRECT_URI", description: "dashboard OAuth redirect", check: v => (isHttpUrl(v) ? null : "must be an http(s) URL") },
    {
        name: "SITE_URL",
        description: "public site origin (required when Stripe premium sales are on, for checkout return URLs)",
        required: env => stripeSalesEnabled(env),
        check: v => (isHttpUrl(v) ? null : "must be an http(s) URL"),
    },
    { name: "DISCORD_PREMIUM_SKU_ID", description: "Discord premium SKU", check: v => (SNOWFLAKE.test(v) ? null : "must be a Discord SKU ID") },
    { name: "DISCORD_TEST_GUILD_ID", description: "test guild", check: v => (SNOWFLAKE.test(v) ? null : "must be a Discord ID") },
    { name: "BOT_OWNER_IDS", description: "bot owner IDs", check: v => (splitList(v).every(id => SNOWFLAKE.test(id)) ? null : "must be a comma-separated list of Discord IDs") },
    { name: "DISCORD_OWNER_ID", description: "legacy single bot owner ID", check: v => (SNOWFLAKE.test(v) ? null : "must be a Discord ID") },
    {
        name: "RELEASE_ANNOUNCE_CHANNEL_ID",
        description: "channel for automatic release posts, or \"off\"",
        check: v => (SNOWFLAKE.test(v) || v.toLowerCase() === "off" ? null : "must be a Discord channel ID or off"),
    },
    { name: "RELEASE_ANNOUNCE_ROLE_ID", description: "role pinged by release posts", check: v => (SNOWFLAKE.test(v) ? null : "must be a Discord role ID") },
    { name: "PORT", description: "web server port", check: v => (/^\d+$/.test(v) && Number(v) > 0 && Number(v) < 65536 ? null : "must be a port number") },
    { name: "LOG_LEVEL", description: "log level", check: oneOf("debug", "info", "warn", "error") },
    { name: "LOG_FORMAT", description: "log format", check: oneOf("json", "pretty") },
    { name: "TRUST_PROXY", description: "Express trust proxy setting", check: clientIp_1.trustProxyProblem },
    { name: "TRUSTED_PROXY_HEADER", description: "client IP header set by the proxy", check: clientIp_1.trustedProxyHeaderProblem },
];
class EnvValidationError extends Error {
    problems;
    constructor(problems) {
        super(`Invalid environment (${problems.length} problem${problems.length === 1 ? "" : "s"}): ${problems.join("; ")}`);
        this.problems = problems;
        this.name = "EnvValidationError";
    }
}
exports.EnvValidationError = EnvValidationError;
/** Every problem with `env`, as "NAME (reason)" strings. Never includes values. */
function envProblems(env = process.env, schema = exports.ENV_SCHEMA) {
    const problems = [];
    for (const rule of schema) {
        const value = clean(env[rule.name]);
        const required = rule.required === true || (typeof rule.required === "function" && rule.required(env));
        if (!value) {
            if (required)
                problems.push(`${rule.name} (missing: ${rule.description})`);
            continue;
        }
        const err = rule.check?.(value, env);
        if (err)
            problems.push(`${rule.name} (${err})`);
    }
    // Stripe: the four values must be complete and consistent once sales are on.
    if (stripeSalesEnabled(env)) {
        problems.push(...(0, stripe_1.missingStripeSettings)(env).map(p => `${p} [Stripe premium sales are on]`));
        const sk = clean(env.STRIPE_SECRET_KEY);
        const pk = clean(env.STRIPE_PUBLISHABLE_KEY);
        if (sk && pk && sk.startsWith("sk_live_") !== pk.startsWith("pk_live_")) {
            problems.push("STRIPE_PUBLISHABLE_KEY (live/test mode does not match STRIPE_SECRET_KEY)");
        }
    }
    return problems;
}
/** Validate the environment; throws EnvValidationError listing every problem. */
function validateEnv(env = process.env) {
    const problems = envProblems(env);
    if (problems.length)
        throw new EnvValidationError(problems);
    return {
        DISCORD_TOKEN: clean(env.DISCORD_TOKEN),
        DISCORD_APPLICATION_ID: clean(env.DISCORD_APPLICATION_ID),
        DISCORD_TEST_GUILD_ID: clean(env.DISCORD_TEST_GUILD_ID),
        MONGO_URI: clean(env.MONGO_URI),
        BOT_ENV: clean(env.BOT_ENV) || "development",
        BOT_OWNER_IDS: parseOwnerIds(env),
        dashboardEnabled: dashboardEnabled(env),
        stripeSalesEnabled: stripeSalesEnabled(env),
    };
}
