/** The /api limit on a shared store: two instances count against one budget. */
import { test } from "node:test";
import assert from "node:assert/strict";
import type { Request, Response } from "express";
import { sharedApiRateLimit } from "../src/web/serverMiddleware";
import { memoryRateLimitStore, type RateLimitStore } from "../src/web/dashboard/rateLimitStore";

function call(mw: ReturnType<typeof sharedApiRateLimit>, ip: string): Promise<number> {
  return new Promise((resolve) => {
    const req = { headers: { "fly-client-ip": ip }, ip } as unknown as Request;
    const res = {
      setHeader() { return res; },
      status(code: number) { resolve(code); return res; },
      json() { return res; },
    } as unknown as Response;
    mw(req, res, () => resolve(200));
  });
}

test("two instances sharing one store hit the limit together", async () => {
  const shared = memoryRateLimitStore();
  const a = sharedApiRateLimit(shared);
  const b = sharedApiRateLimit(shared);
  const codes: number[] = [];
  for (let i = 0; i < 70; i++) codes.push(await call(a, "203.0.113.9"), await call(b, "203.0.113.9"));
  assert.equal(codes.filter(c => c === 200).length, 120);
  assert.equal(codes.filter(c => c === 429).length, 20);
  assert.equal(await call(a, "203.0.113.10"), 200, "another client has its own count");
});

test("a store error lets the request through rather than blocking the API", async () => {
  const broken: RateLimitStore = { hit: async () => { throw new Error("down"); } };
  assert.equal(await call(sharedApiRateLimit(broken), "203.0.113.9"), 200);
});
