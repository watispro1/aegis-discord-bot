/**
 * Plain-English hints for the startup failures operators actually hit, and the
 * one-line startup summary. Pure functions: they read only what they are given
 * and never include secret values, so they are safe to log and easy to test.
 */

function errorCode(err: unknown): string {
  if (err && typeof err === "object") {
    const o = err as { code?: unknown; codeName?: unknown; name?: unknown };
    if (typeof o.code === "string" || typeof o.code === "number") return String(o.code);
    if (typeof o.codeName === "string") return o.codeName;
  }
  return "";
}

function errorText(err: unknown): string {
  if (err instanceof Error) return `${err.name} ${err.message}`;
  return String(err ?? "");
}

/** What to do when Discord rejects the login, or null when the error is something else. */
export function discordLoginHint(err: unknown): string | null {
  const code = errorCode(err);
  const text = errorText(err);
  if (code === "TokenInvalid" || /TokenInvalid|An invalid token was provided/i.test(text)) {
    return "Discord rejected DISCORD_TOKEN. Reset the bot token in the Discord Developer Portal (Bot → Reset Token) and update DISCORD_TOKEN.";
  }
  if (code === "DisallowedIntents" || /disallowed intents/i.test(text)) {
    return "Discord refused a privileged gateway intent. Turn on Server Members Intent and Message Content Intent for the bot in the Developer Portal (Bot → Privileged Gateway Intents).";
  }
  return null;
}

/** What to check when registering slash commands fails, or null when the error is not a known one. */
export function commandRegistrationHint(err: unknown): string | null {
  const status = err && typeof err === "object" ? (err as { status?: unknown }).status : undefined;
  if (status === 401) return "Discord answered 401: DISCORD_TOKEN is wrong or was reset.";
  if (status === 403 || status === 404) return "Discord answered " + String(status) + ": DISCORD_APPLICATION_ID probably does not match the bot token.";
  if (status === 429) return "Discord rate-limited command registration; the commands from the last run stay in place.";
  return null;
}

/** What to check when MongoDB refuses the first connection, or null when the error is not a known one. */
export function mongoConnectHint(err: unknown): string | null {
  const text = errorText(err);
  const code = errorCode(err);
  if (/bad auth|authentication failed|AuthenticationFailed/i.test(text) || code === "18" || code === "AuthenticationFailed") {
    return "MongoDB rejected the username or password in MONGO_URI. Check the database user (not the Atlas login) and URL-encode special characters in the password.";
  }
  if (/ENOTFOUND|querySrv|EAI_AGAIN/i.test(text)) {
    return "The MongoDB host name in MONGO_URI could not be resolved. Copy the connection string again from Atlas (Connect → Drivers).";
  }
  if (/ECONNREFUSED/i.test(text)) {
    return "Nothing is listening at the MongoDB address in MONGO_URI. Check the host and port, or that the local mongod is running.";
  }
  if (/Server selection timed out|MongoServerSelectionError|ETIMEDOUT|timed out/i.test(text)) {
    return "MongoDB did not answer in time. On Atlas, add this host's outbound IP (or 0.0.0.0/0) under Network Access.";
  }
  return null;
}

/** What to do when the web server cannot listen, or null when the error is not a known one. */
export function listenErrorHint(err: unknown, port: number): string | null {
  const code = errorCode(err);
  if (code === "EADDRINUSE") return `Port ${port} is already in use. Stop the other process or set PORT to a free port.`;
  if (code === "EACCES") return `Not allowed to listen on port ${port}. Use a port above 1023 or set PORT.`;
  return null;
}

export interface StartupSummary {
  version: string;
  node: string;
  mode: string;
  dashboard: boolean;
  aegisDb: boolean;
  webCheckout: boolean;
  discordPremium: boolean;
}

/** One line saying what this process is about to run, so a log reader sees the setup at a glance. */
export function formatStartupSummary(s: StartupSummary): string {
  const onOff = (v: boolean) => (v ? "on" : "off");
  return `starting aegis ${s.version} (Node ${s.node.replace(/^v/, "")}, ${s.mode}): dashboard ${onOff(s.dashboard)}, AegisDB mirror ${onOff(s.aegisDb)}, Stripe checkout ${onOff(s.webCheckout)}, Discord Premium ${onOff(s.discordPremium)}`;
}
