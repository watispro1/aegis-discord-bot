/**
 * Graceful shutdown: runs each step in order, once, with a hard deadline.
 *
 * Fly.io sends SIGTERM (fly.toml kill_signal) and kills the machine
 * kill_timeout (30 s) later. Before
 * this helper a second signal started a second shutdown in parallel (closing
 * the database twice), a hung step (a stalled Mongo flush) kept the process
 * alive until it was killed, and the gateway stayed connected while the
 * database was already closed, so late events failed against a closed pool.
 *
 * Steps run sequentially so callers can order them (stop timers, disconnect
 * from Discord so no new events arrive, flush buffers, close the database).
 * A failing step is logged and the rest still run.
 */
import { logger } from "./logger";

export interface ShutdownStep {
  name: string;
  run(): unknown | Promise<unknown>;
  /**
   * Cap for this step alone. When it runs longer, the step is abandoned (logged
   * as failed) and the next step starts, so one slow step (a mirror drain
   * against a down backend) cannot starve the steps after it (closing AegisDB).
   */
  timeoutMs?: number;
}

/** Thrown into the step log when a step outlives its own `timeoutMs`. */
export class StepTimeoutError extends Error {
  constructor(name: string, ms: number) {
    super(`step "${name}" gave up after ${ms}ms`);
    this.name = "StepTimeoutError";
  }
}

/** Runs one step, rejecting with StepTimeoutError once its own cap passes. */
export async function runStep(step: ShutdownStep): Promise<void> {
  const work = Promise.resolve().then(() => step.run());
  if (step.timeoutMs === undefined) {
    await work;
    return;
  }
  const ms = step.timeoutMs;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const cap = new Promise<never>((_, reject) => {
    // Kept referenced (and cleared once the step settles): a hung step with no
    // handles of its own must still hit its cap instead of letting Node exit.
    timer = setTimeout(() => reject(new StepTimeoutError(step.name, ms)), ms);
  });
  try {
    await Promise.race([work, cap]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export interface ShutdownOptions {
  steps: readonly ShutdownStep[];
  /** Hard deadline for all steps together; the process exits with code 1 after it. */
  timeoutMs?: number;
  exit?: (code: number) => void;
  log?: { info(msg: string): void; warn(msg: string, err?: unknown): void; error(msg: string, err?: unknown): void };
}

export const DEFAULT_SHUTDOWN_TIMEOUT_MS = 10_000;
/** A step slower than this is named in the log, so a slow shutdown points at its cause. */
export const SLOW_STEP_MS = 2_000;

export type ShutdownResult = "clean" | "errors" | "timeout";

/**
 * Returns a `shutdown(signal)` function that is safe to call more than once:
 * later calls return the first call's promise instead of starting again.
 */
export function createShutdown(options: ShutdownOptions): (signal: string) => Promise<ShutdownResult> {
  const exit = options.exit ?? ((code: number) => process.exit(code));
  const log = options.log ?? logger;
  const timeoutMs = options.timeoutMs ?? DEFAULT_SHUTDOWN_TIMEOUT_MS;
  let running: Promise<ShutdownResult> | null = null;

  return (signal: string) => {
    if (running) {
      log.info(`received ${signal} while already shutting down; ignoring`);
      return running;
    }
    log.info(`received ${signal}, shutting down (${options.steps.length} steps, ${timeoutMs}ms deadline)`);
    const startedAt = Date.now();
    let current: string | null = null;
    const failedSteps: string[] = [];

    const work = (async (): Promise<ShutdownResult> => {
      for (const step of options.steps) {
        current = step.name;
        const stepStart = Date.now();
        try {
          await runStep(step);
        } catch (err) {
          failedSteps.push(step.name);
          log.warn(`shutdown step "${step.name}" failed:`, err);
        }
        const took = Date.now() - stepStart;
        if (took >= SLOW_STEP_MS) log.warn(`shutdown step "${step.name}" took ${took}ms`);
      }
      current = null;
      return failedSteps.length ? "errors" : "clean";
    })();

    let timer: ReturnType<typeof setTimeout> | undefined;
    const deadline = new Promise<ShutdownResult>((resolve) => {
      // Referenced on purpose: if a hung step leaves no other handle, the
      // deadline still fires, logs the stuck step and exits 1 (it is cleared
      // as soon as the steps finish, so it never delays a clean exit).
      timer = setTimeout(() => resolve("timeout"), timeoutMs);
    });

    running = Promise.race([work, deadline]).then((result) => {
      if (timer) clearTimeout(timer);
      const took = Date.now() - startedAt;
      if (result === "timeout") log.error(`shutdown did not finish within ${timeoutMs}ms (stuck at "${current ?? "?"}"); exiting anyway`);
      else if (result === "errors") log.warn(`shutdown finished in ${took}ms with ${failedSteps.length} failed step(s): ${failedSteps.join(", ")}`);
      else log.info(`shutdown finished cleanly in ${took}ms`);
      exit(result === "timeout" ? 1 : 0);
      return result;
    });
    return running;
  };
}
