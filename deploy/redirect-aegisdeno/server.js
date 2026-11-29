"use strict";
// Answers every request on the old aegisdeno.fly.dev address with a 301 to the
// same path and query on the new site. No dependencies; Node's http module only.
const http = require("node:http");

const DEFAULT_TARGET = "https://aegis-bot-live.fly.dev";

function targetOrigin(raw) {
  try {
    const url = new URL(raw || DEFAULT_TARGET);
    if (url.protocol !== "https:" && url.protocol !== "http:") return DEFAULT_TARGET;
    return url.origin;
  } catch {
    return DEFAULT_TARGET;
  }
}

function createHandler(target = targetOrigin(process.env.TARGET_ORIGIN)) {
  return (req, res) => {
    const raw = req.url || "/";
    const path = raw.split("?")[0];
    if (path === "/healthz") {
      res.writeHead(200, { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" });
      res.end("ok\n");
      return;
    }
    // Collapse leading slashes so "//evil.example" stays a path on the new host.
    const location = target + "/" + raw.replace(/^\/+/, "");
    res.writeHead(301, {
      location,
      "content-type": "text/plain; charset=utf-8",
      "cache-control": "public, max-age=86400",
    });
    res.end(req.method === "HEAD" ? undefined : `Aegis moved to ${location}\n`);
  };
}

if (require.main === module) {
  const port = Number(process.env.PORT) || 8080;
  http.createServer(createHandler()).listen(port, () => {
    console.log(`Redirecting to ${targetOrigin(process.env.TARGET_ORIGIN)} on port ${port}`);
  });
}

module.exports = { createHandler, targetOrigin, DEFAULT_TARGET };
