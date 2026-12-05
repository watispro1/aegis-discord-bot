/**
 * Wraps an event listener (Discord client events, collector "end" handlers,
 * timers) so a thrown error or a rejected promise is logged instead of
 * escaping as an unhandled rejection.
 *
 * EventEmitter ignores the promise an async listener returns, so before this
 * a failing `async` handler became an unhandled rejection, which used to shut
 * the whole bot down (see utils/fatal.ts). The wrapper returns a plain
 * `void` function, which is also what @typescript-eslint/no-misused-promises
 * wants to see where a void callback is expected.
 */
import { logger } from "./logger";

export interface ListenerLog {
  error(msg: string, ...args: unknown[]): void;
}

let failures = 0;

/** How many wrapped listeners have failed since the process started (for diagnostics). */
export function listenerFailureCount(): number {
  return failures;
}

/** Test helper. */
export function resetListenerFailureCount(): void {
  failures = 0;
}

function report(label: string, err: unknown, log: ListenerLog): void {
  failures++;
  try {
    log.error(`Event handler failed (${label}):`, err);
  } catch {
    // A broken logger must not turn a handled error into an unhandled one.
  }
}

/**
 * Returns `fn` as a listener that never throws and never leaves a rejected
 * promise behind. `label` names the event in the log line.
 */
export function safeListener<A extends unknown[]>(
  label: string,
  fn: (...args: A) => unknown,
  log: ListenerLog = logger,
): (...args: A) => void {
  return (...args: A): void => {
    let result: unknown;
    try {
      result = fn(...args);
    } catch (err) {
      report(label, err, log);
      return;
    }
    if (result && typeof (result as PromiseLike<unknown>).then === "function") {
      (result as PromiseLike<unknown>).then(undefined, (err: unknown) => report(label, err, log));
    }
  };
}
