"use strict";
// Starts the redirect on a free local port and checks a few paths. Run: node verify.js
const http = require("node:http");
const assert = require("node:assert/strict");
const { createHandler } = require("./server");

const server = http.createServer(createHandler("https://aegis-bot-live.fly.dev"));
server.listen(0, "127.0.0.1", async () => {
  const { port } = server.address();
  const get = path =>
    new Promise((resolve, reject) => {
      http.get({ host: "127.0.0.1", port, path }, res => {
        res.resume();
        resolve({ status: res.statusCode, location: res.headers.location });
      }).on("error", reject);
    });
  try {
    const cases = [
      ["/", "https://aegis-bot-live.fly.dev/"],
      ["/changelog", "https://aegis-bot-live.fly.dev/changelog"],
      ["/dashboard/callback?code=abc&state=xyz", "https://aegis-bot-live.fly.dev/dashboard/callback?code=abc&state=xyz"],
      ["//evil.example/x", "https://aegis-bot-live.fly.dev/evil.example/x"],
    ];
    for (const [path, want] of cases) {
      const r = await get(path);
      assert.equal(r.status, 301, path);
      assert.equal(r.location, want, path);
      console.log(`ok 301 ${path} -> ${r.location}`);
    }
    const health = await get("/healthz");
    assert.equal(health.status, 200);
    console.log("ok 200 /healthz");
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  } finally {
    server.close();
  }
});
