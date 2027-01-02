/**
 * Revalidation for rendered public pages (website 1.3.0). Each cached page
 * gets a weak ETag from a hash of its HTML, so a browser or crawler that
 * comes back after `max-age` asks "has it changed?" and gets an empty 304
 * instead of the whole page again. Weak (W/) because the same page may be
 * sent gzipped or not; the markup is what the tag stands for.
 */
import { createHash } from "node:crypto";
import { etagMatches } from "./serverMiddleware";

/** Weak ETag for a rendered page: W/"<22 base64url chars of sha256>". Pure. */
export function htmlEtag(html: string): string {
  return `W/"${createHash("sha256").update(html, "utf8").digest("base64url").slice(0, 22)}"`;
}

/** Whether a request's If-None-Match names this page's ETag (weak comparison). Pure. */
export function htmlNotModified(ifNoneMatch: unknown, etag: string): boolean {
  if (typeof ifNoneMatch !== "string" || !ifNoneMatch) return false;
  return etagMatches(ifNoneMatch, etag.replace(/^W\//, ""));
}
