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
 * In production (the Docker image and FadeHost set NODE_ENV=production) the
 * host's environment variables are the only source, so a stray `.env` baked
 * into an image or upload bundle can never override them.
 */
import * as dotenv from "dotenv";
import { webCheckoutEnabled } from "./stripe";
export { stripeEnvWarnings } from "./stripe";
import { MIN_SESSION_SECRET_LENGTH } from "../web/dashboard/config";
import { trustProxyProblem, trustedProxyHeaderProblem } from "../web/clientIp";
import { aegisDbEnabled, aegisDbEnabledProblem } from "./aegisDbSwitch";
import { votePerkEnvProblem } from "../services/topggVotes";

type Env = Record<string, string | undefined>;

/** Load `.env` into process.env unless NODE_ENV is production. Returns whether it was attempted. */
export function loadDotenv(env: Env = process.env): boolean {
  if (env.NODE_ENV === "production") return false;
  dotenv.config({ quiet: true });
  return true;
}

loadDotenv();

/**
 * Used only when neither BOT_OWNER_IDS nor DISCORD_OWNER_ID is set, so an
 * existing deploy keeps its owner after upgrading. Documented in .env.example
 * and DEPLOYMENT.md; set BOT_OWNER_IDS to replace it.
 */
export const DEFAULT_BOT_OWNER_ID = "1320058519642177668";

const SNOWFLAKE = /^\d{17,20}$/;

function clean(v: string | undefined): string {
  return (v ?? "").trim();
}

function splitList(v: string | undefined): string[] {
  return clean(v).split(",").map(s => s.trim()).filter(Boolean);
}

/**
 * Bot owner IDs (who may run /developer and /sync): BOT_OWNER_IDS (comma list)
 * plus the legacy single DISCORD_OWNER_ID. When both are empty, DEFAULT_BOT_OWNER_ID.
 * Entries that are not Discord IDs are ignored here; validateEnv() reports them.
 */
export function parseOwnerIds(env: Env = process.env): Set<string> {
  const ids = [...splitList(env.BOT_OWNER_IDS), clean(env.DISCORD_OWNER_ID)].filter(id => SNOWFLAKE.test(id));
  return new Set(ids.length ? ids : [DEFAULT_BOT_OWNER_ID]);
}

export const BOT_OWNER_IDS: ReadonlySet<string> = parseOwnerIds();

/** Whether BOT_OWNER_IDS or DISCORD_OWNER_ID names at least one valid owner (false means DEFAULT_BOT_OWNER_ID is in use). */
export function hasConfiguredOwner(env: Env = process.env): boolean {
  return [...splitList(env.BOT_OWNER_IDS), clean(env.DISCORD_OWNER_ID)].some(id => SNOWFLAKE.test(id));
}

function isHttpUrl(v: string): boolean {
  try {
    const u = new URL(v);
    return u.protocol === "https:" || u.protocol === "http:";
  } catch {
    return false;
  }
}

/** Control characters (line breaks, tabs, NUL) never belong in a single-line setting; they come from a bad paste. */
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;

/** A pasted secret or token still wrapped in quotes, or with control characters in it. */
function pastedValueProblem(v: string): string | null {
  if (CONTROL_CHARS.test(v)) return "contains a line break or control character";
  if (/^(["'`]).*\1$/.test(v)) return "is wrapped in quotes; remove them";
  return null;
}

/**
 * Same value as METRICS_SECRET_MIN_LENGTH in src/web/metricsRoute.ts (a test keeps them equal). Not imported
 * from there: this module loads first, before .env, and metricsRoute pulls in the logger.
 */
export const METRICS_SECRET_MIN_LENGTH = 16;

/** Minimum length for shared secrets that guard an endpoint (TOPGG_WEBHOOK_AUTH); shorter only warns. */
export const MIN_ENDPOINT_SECRET_LENGTH = 16;

/** Values JOIN_WELCOME understands (anything off-like turns the join welcome off). */
const JOIN_WELCOME_VALUES = ["on", "off", "true", "false", "1", "0", "yes", "no", "enabled", "disabled"];

const EMAIL = /^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[a-z]{2,}$/i;

function isPort(v: string): boolean {
  return /^\d+$/.test(v) && Number(v) > 0 && Number(v) < 65536;
}

/** True when BOT_ENV (else NODE_ENV) says development or test; same rule AegisDB uses. */
function isDev(env: Env): boolean {
  const mode = env.BOT_ENV || env.NODE_ENV || "";
  return mode === "development" || mode === "test";
}

/** The web dashboard is opted into by setting its OAuth client secret. */
export function dashboardEnabled(env: Env): boolean {
  return Boolean(clean(env.DISCORD_CLIENT_SECRET));
}

/**
 * Premium sales through Stripe (web checkout) are on exactly when the full,
 * valid Stripe config is present (webCheckoutEnabled / readStripeConfig).
 * Stripe settings are never fatal at startup: absent, partial or malformed
 * STRIPE_* values only keep web checkout off (the web server logs which ones
 * are missing), so the bot always boots and Premium stays on sale in Discord.
 */
export function stripeSalesEnabled(env: Env): boolean {
  return webCheckoutEnabled(env);
}

export interface EnvRule {
  name: string;
  /** Who needs it, shown in the error. */
  description: string;
  /** Required always (true) or only when this returns true. Omit for optional. */
  required?: true | ((env: Env) => boolean);
  /** Return an error string for a present value that is invalid. */
  check?: (value: string, env: Env) => string | null;
}

const oneOf = (...allowed: string[]) => (v: string) =>
  allowed.includes(v.toLowerCase()) ? null : `must be one of ${allowed.join(", ")}`;

/** Every variable the bot validates at startup. Optional ones are checked only when set. */
export const ENV_SCHEMA: readonly EnvRule[] = [
  { name: "DISCORD_TOKEN", description: "bot token", required: true },
  { name: "DISCORD_APPLICATION_ID", description: "application (client) ID", required: true, check: v => (SNOWFLAKE.test(v) ? null : "must be a Discord ID") },
  { name: "MONGO_URI", description: "MongoDB connection string", required: true, check: v => (/^mongodb(\+srv)?:\/\//.test(v) ? null : "must start with mongodb:// or mongodb+srv://") },
  {
    name: "AEGIS_DB_ENABLED",
    description: "AegisDB mirror switch: true to run the mirror, false (default) to run on MongoDB only",
    check: aegisDbEnabledProblem,
  },
  {
    name: "AEGIS_BACKEND_URL",
    description: "external AegisDB URL (normally unset)",
    // Ignored while AegisDB is off, so only checked when it is on.
    check: (v, env) => (!aegisDbEnabled(env) || isHttpUrl(v) ? null : "must be an http(s) URL such as http://other-host:4000"),
  },
  {
    name: "AEGIS_DB_PORT",
    description: "port of AegisDB's local HTTP API",
    check: (v, env) => (!aegisDbEnabled(env) || isPort(v) ? null : "must be a port number (1-65535)"),
  },
  {
    name: "AEGIS_BACKEND_SECRET",
    description: "AegisDB shared secret (required outside development when AEGIS_DB_ENABLED=true; AegisDB refuses to start without it)",
    required: env => !isDev(env) && aegisDbEnabled(env),
  },
  {
    name: "DASHBOARD_SESSION_SECRET",
    description: "dashboard session secret (required when DISCORD_CLIENT_SECRET turns the dashboard on)",
    required: dashboardEnabled,
    check: v => (v.length >= MIN_SESSION_SECRET_LENGTH ? null : `must be at least ${MIN_SESSION_SECRET_LENGTH} characters`),
  },
  { name: "DASHBOARD_REDIRECT_URI", description: "dashboard OAuth redirect", check: v => (isHttpUrl(v) ? null : "must be an http(s) URL") },
  {
    name: "SITE_URL",
    description: "public site origin (links in bot replies; optional)",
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
  { name: "PORT", description: "web server port", check: v => (isPort(v) ? null : "must be a port number (1-65535)") },
  { name: "TOPGG_VOTE_COINS", description: "top.gg voter bonus (coins, 0 = off)", check: v => votePerkEnvProblem("TOPGG_VOTE_COINS", v) },
  { name: "TOPGG_VOTE_WEEKEND_MULTIPLIER", description: "top.gg weekend vote multiplier", check: v => votePerkEnvProblem("TOPGG_VOTE_WEEKEND_MULTIPLIER", v) },
  {
    name: "TOPGG_TOKEN",
    description: "top.gg API token for server-count posting (optional; posting is off without it)",
    check: v => pastedValueProblem(v) ?? (/\s/.test(v) ? "must be the top.gg API token, with no spaces" : null),
  },
  {
    name: "TOPGG_WEBHOOK_AUTH",
    description: "shared secret top.gg sends to POST /webhooks/topgg (optional; the webhook answers 503 without it)",
    check: pastedValueProblem,
  },
  {
    name: "METRICS_SECRET",
    description: "bearer secret for /metrics (optional; shorter than 16 characters keeps /metrics off, with a warning)",
    check: pastedValueProblem,
  },
  {
    name: "DISCORD_CLEAR_GUILD_IDS",
    description: "servers whose guild-scoped commands are cleared at startup",
    check: v => (splitList(v).every(id => SNOWFLAKE.test(id)) ? null : "must be a comma-separated list of Discord server IDs"),
  },
  {
    name: "JOIN_WELCOME",
    description: "the \"Run /help to get started\" message when Thalor joins a server",
    check: v => (JOIN_WELCOME_VALUES.includes(v.toLowerCase()) ? null : `must be one of ${JOIN_WELCOME_VALUES.join(", ")}`),
  },
  { name: "CONTACT_EMAIL", description: "contact address on the legal pages", check: v => (EMAIL.test(v) ? null : "must be an email address such as legal@example.com") },
  {
    name: "AEGIS_DB_PATH",
    description: "AegisDB data directory",
    check: v => (CONTROL_CHARS.test(v) ? "contains a line break or control character" : /^[a-z][a-z0-9+.-]*:\/\//i.test(v) ? "must be a directory path, not a URL" : null),
  },
  { name: "BETA_GUILD_ID", description: "beta test server", check: v => (SNOWFLAKE.test(v) ? null : "must be a Discord server ID") },
  { name: "LOG_LEVEL", description: "log level", check: oneOf("debug", "info", "warn", "error") },
  { name: "LOG_FORMAT", description: "log format", check: oneOf("json", "pretty") },
  { name: "TRUST_PROXY", description: "Express trust proxy setting", check: trustProxyProblem },
  { name: "TRUSTED_PROXY_HEADER", description: "client IP header set by the proxy", check: trustedProxyHeaderProblem },
];

/** Where every variable is explained; named in the startup error. */
export const ENV_DOCS_HINT = "See DEPLOYMENT.md, \"Environment Variables Reference\", or .env.example.";

export class EnvValidationError extends Error {
  constructor(readonly problems: readonly string[]) {
    // One problem per line so a long list stays readable in the host's log viewer.
    super(
      `Invalid environment (${problems.length} problem${problems.length === 1 ? "" : "s"}); fix all of them before restarting:\n` +
      problems.map(p => `  - ${p}`).join("\n") +
      `\n${ENV_DOCS_HINT}`,
    );
    this.name = "EnvValidationError";
  }
}

/** Every problem with `env`, as "NAME (reason)" strings. Never includes values. */
export function envProblems(env: Env = process.env, schema: readonly EnvRule[] = ENV_SCHEMA): string[] {
  const problems: string[] = [];
  for (const rule of schema) {
    const value = clean(env[rule.name]);
    const required = rule.required === true || (typeof rule.required === "function" && rule.required(env));
    if (!value) {
      if (required) problems.push(`${rule.name} (missing: ${rule.description})`);
      continue;
    }
    const err = rule.check?.(value, env);
    if (err) problems.push(`${rule.name} (${err})`);
  }
  // Stripe is deliberately absent: a missing or partial STRIPE_* set only keeps web
  // checkout off (the web server logs stripeEnvWarnings), it never stops the bot from starting.
  return problems;
}

/**
 * Non-fatal notes for the startup log: values the bot quietly falls back from
 * or ignores, so a typo does not go unnoticed. Never includes secret values.
 */
export function envWarnings(env: Env = process.env): string[] {
  const out: string[] = [];
  const botEnv = clean(env.BOT_ENV).toLowerCase();
  if (botEnv && !["development", "production", "test"].includes(botEnv)) {
    out.push(`BOT_ENV is "${clean(env.BOT_ENV)}"; expected development, production or test (treated as production)`);
  }
  if (clean(env.NODE_ENV) === "production" && (botEnv === "development" || botEnv === "test")) {
    out.push(`NODE_ENV is production but BOT_ENV is ${botEnv}; development rules apply (AegisDB secret not required)`);
  }
  const store = clean(env.RATE_LIMIT_STORE).toLowerCase();
  if (store && store !== "memory" && store !== "mongo") out.push(`RATE_LIMIT_STORE is "${clean(env.RATE_LIMIT_STORE)}"; expected memory or mongo (using memory)`);
  for (const name of ["SUPPORT_SERVER_URL", "BOT_INVITE_URL"] as const) {
    const v = clean(env[name]);
    if (v && !isHttpUrl(v)) out.push(`${name} is not an http(s) URL; using the default`);
  }
  if (clean(env.BOT_INVITE_URL).startsWith("http://")) out.push("BOT_INVITE_URL must be https; using the site's /invite redirect");
  const legacy = clean(env.LEGACY_HOSTS);
  if (legacy) {
    const bad = legacy.split(",").map(h => h.trim()).filter(h => h && !/^[a-z0-9.-]+(:\d+)?$/i.test(h));
    if (bad.length) out.push(`LEGACY_HOSTS: ignoring ${bad.length} entr${bad.length === 1 ? "y" : "ies"} that are not hostnames (no scheme or path)`);
  }
  if (botEnv === "production" && !hasConfiguredOwner(env)) {
    out.push(
      `BOT_OWNER_IDS and DISCORD_OWNER_ID are not set, so the built-in owner ${DEFAULT_BOT_OWNER_ID} can run /developer and /sync. ` +
      "Set BOT_OWNER_IDS to your own Discord ID if this is not your deployment",
    );
  }
  const metrics = clean(env.METRICS_SECRET);
  if (metrics && metrics.length < METRICS_SECRET_MIN_LENGTH) {
    out.push(`SECURITY: METRICS_SECRET is shorter than ${METRICS_SECRET_MIN_LENGTH} characters, so /metrics stays OFF; use a long random value (e.g. openssl rand -hex 32)`);
  }
  const webhookAuth = clean(env.TOPGG_WEBHOOK_AUTH);
  if (webhookAuth && webhookAuth.length < MIN_ENDPOINT_SECRET_LENGTH) {
    out.push(`SECURITY: TOPGG_WEBHOOK_AUTH is shorter than ${MIN_ENDPOINT_SECRET_LENGTH} characters; anyone who guesses it can post fake votes. Use a long random value`);
  }
  if (!aegisDbEnabled(env)) {
    const ignored = ["AEGIS_BACKEND_URL", "AEGIS_DB_PORT", "AEGIS_DB_PATH"].filter(k => clean(env[k]));
    if (ignored.length) out.push(`${ignored.join(", ")} set but AegisDB is off, so ignored; set AEGIS_DB_ENABLED=true to use ${ignored.length === 1 ? "it" : "them"}`);
  }
  return out;
}

export interface BotEnv {
  DISCORD_TOKEN: string;
  DISCORD_APPLICATION_ID: string;
  DISCORD_TEST_GUILD_ID: string;
  MONGO_URI: string;
  BOT_ENV: string;
  BOT_OWNER_IDS: ReadonlySet<string>;
  dashboardEnabled: boolean;
  stripeSalesEnabled: boolean;
}

/** Validate the environment; throws EnvValidationError listing every problem. */
export function validateEnv(env: Env = process.env): BotEnv {
  const problems = envProblems(env);
  if (problems.length) throw new EnvValidationError(problems);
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
