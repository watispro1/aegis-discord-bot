/** Graceful close of the site's HTTP server, kept apart from server.ts so it is cheap to import and test. */
import type { Server } from "node:http";
import { logger } from "../utils/logger";

/** How long shutdown waits for in-flight requests before closing their connections. */
export const WEB_DRAIN_MS = 2_000;

/** Closes `server`, giving in-flight requests up to `drainMs` before cutting the remaining connections. */
export async function closeServer(server: Server, drainMs = WEB_DRAIN_MS): Promise<void> {
  if (!server.listening) return;
  const closed = new Promise<void>((resolve) => server.close(() => resolve()));
  // Keep-alive sockets go idle as their last response finishes; close them as they do.
  server.closeIdleConnections?.();
  const sweep = setInterval(() => server.closeIdleConnections?.(), 100);
  sweep.unref?.();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<"late">((resolve) => { timer = setTimeout(() => resolve("late"), drainMs); timer.unref?.(); });
  const result = await Promise.race([closed.then(() => "closed" as const), late]);
  if (timer) clearTimeout(timer);
  clearInterval(sweep);
  if (result === "late") {
    logger.warn(`Web server: requests still open after ${drainMs}ms; closing their connections.`);
    server.closeAllConnections?.();
    await closed;
  }
}
