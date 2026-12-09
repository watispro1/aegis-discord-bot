/**
 * Encryption at rest for the Discord OAuth access token kept in a dashboard
 * session. Server-side only: the token never reaches the browser, and the
 * cookie format is unchanged.
 *
 * The key is derived (HKDF-SHA256) from the raw session ID, salted with
 * DASHBOARD_SESSION_SECRET. The database only ever holds the session ID's
 * SHA-256, so a copy of the sessions collection (a backup, a leaked dump) cannot
 * decrypt the tokens: that needs the visitor's cookie and the server's secret.
 * AES-256-GCM authenticates the ciphertext, so a tampered value fails to open.
 *
 * Stored format: `enc1:` + base64url(iv[12] | tag[16] | ciphertext).
 * Sessions written before this change hold the plain token; they are still
 * read, and end on their own within the session lifetime.
 */
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";

export const SEALED_TOKEN_PREFIX = "enc1:";
const INFO = "thalor-dashboard-oauth-token-v1";
const AAD = Buffer.from("discord-access-token", "utf8");

function keyFor(sessionId: string, secret: string): Buffer {
  return Buffer.from(
    hkdfSync("sha256", Buffer.from(sessionId, "utf8"), Buffer.from(secret, "utf8"), INFO, 32),
  );
}

/** Whether a stored value is an encrypted token (rather than a legacy plain one). */
export function isSealedToken(value: unknown): value is string {
  return typeof value === "string" && value.startsWith(SEALED_TOKEN_PREFIX);
}

/** Encrypt a token for storage under this session. */
export function sealToken(token: string, sessionId: string, secret: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", keyFor(sessionId, secret), iv);
  cipher.setAAD(AAD);
  const body = Buffer.concat([cipher.update(token, "utf8"), cipher.final()]);
  return SEALED_TOKEN_PREFIX + Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64url");
}

/**
 * The token from a stored value: decrypted when sealed, as-is when it is a
 * legacy plain token, null when it does not open (wrong session or secret,
 * tampered or truncated).
 */
export function openToken(stored: unknown, sessionId: string, secret: string): string | null {
  if (typeof stored !== "string" || !stored) return null;
  if (!isSealedToken(stored)) return stored;
  try {
    const raw = Buffer.from(stored.slice(SEALED_TOKEN_PREFIX.length), "base64url");
    if (raw.length < 12 + 16 + 1) return null;
    const decipher = createDecipheriv(
      "aes-256-gcm",
      keyFor(sessionId, secret),
      raw.subarray(0, 12),
    );
    decipher.setAAD(AAD);
    decipher.setAuthTag(raw.subarray(12, 28));
    return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}
