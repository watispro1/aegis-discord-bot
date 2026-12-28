import { createHash, timingSafeEqual } from "node:crypto";

/** Constant-time string comparison (hashing first makes the lengths equal). */
export function constantTimeEquals(provided: string, expected: string): boolean {
  const a = createHash("sha256").update(provided, "utf8").digest();
  const b = createHash("sha256").update(expected, "utf8").digest();
  return timingSafeEqual(a, b) && provided.length === expected.length;
}
