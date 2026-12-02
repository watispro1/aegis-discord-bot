"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.DiscordOAuthError = exports.OAUTH_SCOPES = exports.DISCORD_API = exports.DISCORD_AUTHORIZE_URL = void 0;
exports.authorizeUrl = authorizeUrl;
exports.exchangeCode = exchangeCode;
exports.fetchUser = fetchUser;
exports.fetchUserGuilds = fetchUserGuilds;
exports.revokeToken = revokeToken;
exports.DISCORD_AUTHORIZE_URL = "https://discord.com/oauth2/authorize";
exports.DISCORD_API = "https://discord.com/api/v10";
exports.OAUTH_SCOPES = "identify guilds";
class DiscordOAuthError extends Error {
    status;
    constructor(message, status) {
        super(message);
        this.status = status;
        this.name = "DiscordOAuthError";
    }
}
exports.DiscordOAuthError = DiscordOAuthError;
function authorizeUrl(cfg, state) {
    const url = new URL(exports.DISCORD_AUTHORIZE_URL);
    url.searchParams.set("response_type", "code");
    url.searchParams.set("client_id", cfg.clientId);
    url.searchParams.set("scope", exports.OAUTH_SCOPES);
    url.searchParams.set("redirect_uri", cfg.redirectUri);
    url.searchParams.set("state", state);
    return url.toString();
}
function basicAuth(cfg) {
    return `Basic ${Buffer.from(`${cfg.clientId}:${cfg.clientSecret}`).toString("base64")}`;
}
async function readJson(res, what) {
    if (!res.ok) {
        // Discord error bodies can echo request details; keep only the status.
        throw new DiscordOAuthError(`${what} failed with HTTP ${res.status}`, res.status);
    }
    const body = (await res.json().catch(() => null));
    if (!body || typeof body !== "object")
        throw new DiscordOAuthError(`${what} returned an unreadable body`, res.status);
    return body;
}
async function exchangeCode(cfg, code, fetchImpl = fetch) {
    const res = await fetchImpl(`${exports.DISCORD_API}/oauth2/token`, {
        method: "POST",
        headers: {
            "Content-Type": "application/x-www-form-urlencoded",
            Authorization: basicAuth(cfg),
            Accept: "application/json",
        },
        body: new URLSearchParams({ grant_type: "authorization_code", code, redirect_uri: cfg.redirectUri }).toString(),
        signal: AbortSignal.timeout(10_000),
    });
    const body = await readJson(res, "Token exchange");
    const accessToken = typeof body.access_token === "string" ? body.access_token : "";
    const scope = typeof body.scope === "string" ? body.scope : "";
    if (!accessToken)
        throw new DiscordOAuthError("Token exchange returned no access token", res.status);
    const scopes = new Set(scope.split(/\s+/));
    if (!scopes.has("identify") || !scopes.has("guilds")) {
        throw new DiscordOAuthError("Discord did not grant the identify and guilds scopes", 400);
    }
    const expires = Number(body.expires_in);
    return { accessToken, scope, expiresInSeconds: Number.isFinite(expires) && expires > 0 ? expires : 3600 };
}
async function fetchUser(accessToken, fetchImpl = fetch) {
    const res = await fetchImpl(`${exports.DISCORD_API}/users/@me`, {
        headers: { Authorization: `Bearer ${accessToken}`, Accept: "application/json" },
        signal: AbortSignal.timeout(10_000),
    });
    const body = await readJson(res, "User lookup");
    if (typeof body.id !== "string" || !/^\d{17,20}$/.test(body.id))
        throw new DiscordOAuthError("User lookup returned no ID", res.status);
    return {
        id: body.id,
        username: typeof body.username === "string" ? body.username : "unknown",
        globalName: typeof body.global_name === "string" ? body.global_name : null,
        avatar: typeof body.avatar === "string" && /^(a_)?[0-9a-f]{32}$/.test(body.avatar) ? body.avatar : null,
    };
}
async function fetchUserGuilds(accessToken, fetchImpl = fetch) {
    const res = await fetchImpl(`${exports.DISCORD_API}/users/@me/guilds`, {
        headers: { Authorization: `Bearer ${accessToken}`, Accept: "application/json" },
        signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok)
        throw new DiscordOAuthError(`Guild list failed with HTTP ${res.status}`, res.status);
    const body = (await res.json().catch(() => null));
    if (!Array.isArray(body))
        throw new DiscordOAuthError("Guild list returned an unreadable body", res.status);
    return body.flatMap((g) => {
        if (!g || typeof g !== "object")
            return [];
        const o = g;
        if (typeof o.id !== "string" || typeof o.name !== "string")
            return [];
        return [{
                id: o.id,
                name: o.name.slice(0, 100),
                icon: typeof o.icon === "string" ? o.icon : null,
                owner: o.owner === true,
                permissions: typeof o.permissions === "string" ? o.permissions : "0",
            }];
    });
}
/** Best effort: tell Discord to drop the token on logout. Errors are swallowed. */
async function revokeToken(cfg, accessToken, fetchImpl = fetch) {
    await fetchImpl(`${exports.DISCORD_API}/oauth2/token/revoke`, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded", Authorization: basicAuth(cfg) },
        body: new URLSearchParams({ token: accessToken, token_type_hint: "access_token" }).toString(),
        signal: AbortSignal.timeout(5_000),
    }).catch(() => null);
}
