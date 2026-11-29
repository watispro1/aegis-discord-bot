/** Client IP for rate limiting: no spoofable header is trusted unless TRUSTED_PROXY_HEADER names it. */
import { test } from "node:test";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import express from "express";
import { clientIp, parseTrustProxy, trustProxySetting, trustedProxyHeader, trustProxyProblem, trustedProxyHeaderProblem, DEFAULT_TRUST_PROXY } from "../src/web/clientIp";
import { envProblems } from "../src/config/env";

test("by default Fly-Client-IP, CF-Connecting-IP and X-Real-IP are ignored; req.ip wins", () => {
  const req = { headers: { "fly-client-ip": "1.1.1.1", "cf-connecting-ip": "2.2.2.2", "x-real-ip": "3.3.3.3" }, ip: "198.51.100.7" };
  assert.equal(clientIp(req, trustedProxyHeader({})), "198.51.100.7");
  assert.equal(clientIp({ headers: {}, socket: { remoteAddress: "10.0.0.2" } }, ""), "10.0.0.2");
  assert.equal(clientIp({ headers: {} }, ""), "unknown");
});

test("TRUSTED_PROXY_HEADER: the named header is used when it holds a valid IP", () => {
  const header = trustedProxyHeader({ TRUSTED_PROXY_HEADER: " CF-Connecting-IP " });
  assert.equal(header, "cf-connecting-ip");
  assert.equal(clientIp({ headers: { "cf-connecting-ip": "203.0.113.5" }, ip: "10.0.0.1" }, header), "203.0.113.5");
  assert.equal(clientIp({ headers: { "cf-connecting-ip": "2001:db8::1" }, ip: "10.0.0.1" }, header), "2001:db8::1");
  assert.equal(clientIp({ headers: { "cf-connecting-ip": "203.0.113.5, 10.0.0.9" }, ip: "10.0.0.1" }, header), "203.0.113.5");
  // Missing, junk or oversized values fall back to req.ip instead of becoming a bucket key.
  assert.equal(clientIp({ headers: {}, ip: "10.0.0.1" }, header), "10.0.0.1");
  assert.equal(clientIp({ headers: { "cf-connecting-ip": "not-an-ip" }, ip: "10.0.0.1" }, header), "10.0.0.1");
  assert.equal(clientIp({ headers: { "cf-connecting-ip": "x".repeat(100) }, ip: "10.0.0.1" }, header), "10.0.0.1");
  // Fly-Client-IP is trusted only when explicitly configured.
  assert.equal(clientIp({ headers: { "fly-client-ip": "203.0.113.8" }, ip: "10.0.0.1" }, header), "10.0.0.1");
  assert.equal(clientIp({ headers: { "fly-client-ip": "203.0.113.8" }, ip: "10.0.0.1" }, trustedProxyHeader({ TRUSTED_PROXY_HEADER: "fly-client-ip" })), "203.0.113.8");
  assert.equal(trustedProxyHeader({ TRUSTED_PROXY_HEADER: "bad header!" }), "");
});

test("TRUST_PROXY parsing: default one hop, counts, booleans, proxy lists; junk is rejected", () => {
  assert.equal(parseTrustProxy(undefined), DEFAULT_TRUST_PROXY);
  assert.equal(parseTrustProxy(""), 1);
  assert.equal(parseTrustProxy("2"), 2);
  assert.equal(parseTrustProxy("0"), 0);
  assert.equal(parseTrustProxy("false"), false);
  assert.equal(parseTrustProxy("true"), true);
  assert.equal(parseTrustProxy("loopback, 10.0.0.0/8"), "loopback,10.0.0.0/8");
  assert.equal(parseTrustProxy("one hop"), null);
  assert.equal(trustProxySetting({ TRUST_PROXY: "nonsense" }), DEFAULT_TRUST_PROXY);
  assert.equal(trustProxyProblem("2"), null);
  assert.ok(trustProxyProblem("nonsense"));
  assert.equal(trustedProxyHeaderProblem("cf-connecting-ip"), null);
  assert.ok(trustedProxyHeaderProblem("cf connecting ip"));
});

test("startup check reports a malformed TRUST_PROXY or TRUSTED_PROXY_HEADER", () => {
  const base = { DISCORD_TOKEN: "t", DISCORD_APPLICATION_ID: "123456789012345678", MONGO_URI: "mongodb://x", BOT_ENV: "test" };
  const ok = envProblems({ ...base, TRUST_PROXY: "1", TRUSTED_PROXY_HEADER: "cf-connecting-ip" });
  assert.deepEqual(ok, []);
  const problems = envProblems({ ...base, TRUST_PROXY: "lots", TRUSTED_PROXY_HEADER: "a b" }).join("\n");
  assert.match(problems, /TRUST_PROXY/);
  assert.match(problems, /TRUSTED_PROXY_HEADER/);
});

/** Run one request through a real Express app with the given trust proxy setting and headers. */
async function ipSeenBy(trust: boolean | number | string, headers: Record<string, string>, header = ""): Promise<string> {
  const app = express();
  app.set("trust proxy", trust);
  app.get("/", (req, res) => { res.send(clientIp(req, header)); });
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>(resolve => server.once("listening", () => resolve()));
  try {
    const { port } = server.address() as AddressInfo;
    const res = await fetch(`http://127.0.0.1:${port}/`, { headers });
    return await res.text();
  } finally {
    server.close();
  }
}

test("Express with the default one hop: a forged X-Forwarded-For prefix cannot choose the bucket", async () => {
  // The client forged "6.6.6.6"; the one trusted proxy appended the real address 203.0.113.20.
  assert.equal(await ipSeenBy(DEFAULT_TRUST_PROXY, { "x-forwarded-for": "6.6.6.6, 203.0.113.20" }), "203.0.113.20");
  assert.equal(await ipSeenBy(DEFAULT_TRUST_PROXY, { "fly-client-ip": "6.6.6.6", "cf-connecting-ip": "6.6.6.6" }), "127.0.0.1");
  assert.equal(await ipSeenBy(false, { "x-forwarded-for": "203.0.113.20" }), "127.0.0.1");
  assert.equal(await ipSeenBy(DEFAULT_TRUST_PROXY, { "cf-connecting-ip": "203.0.113.30" }, "cf-connecting-ip"), "203.0.113.30");
});
