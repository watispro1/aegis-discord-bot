/**
 * In-process counters for the optional /metrics endpoint (src/web/metricsRoute.ts):
 * commands run, refused by Discord, and failed, overall and per command, plus
 * component (button and menu) errors. Counted since the process started and
 * never persisted. Per-command counts are keyed by registered command names
 * only, so the map is bounded by the command registry.
 */

export interface CommandCounts {
  runs: number;
  /** Known Discord refusals (a missing permission, a deleted message). */
  refused: number;
  /** Unexpected errors: the ones that get an error ID in the log. */
  errors: number;
}

export type CommandOutcome = "ok" | "refused" | "error";

/** Upper bound on distinct names kept, as a guard; the registry has far fewer. */
const MAX_NAMES = 500;

export class BotMetrics {
  private readonly perCommand = new Map<string, CommandCounts>();
  private componentErrorCount = 0;

  /** Records one finished command run (slash command or Apps menu). */
  recordCommand(name: string, outcome: CommandOutcome): void {
    const key = String(name || "unknown").slice(0, 64);
    let counts = this.perCommand.get(key);
    if (!counts) {
      if (this.perCommand.size >= MAX_NAMES) return;
      counts = { runs: 0, refused: 0, errors: 0 };
      this.perCommand.set(key, counts);
    }
    counts.runs++;
    if (outcome === "refused") counts.refused++;
    if (outcome === "error") counts.errors++;
  }

  /** Records an unexpected error while handling a button, menu or modal. */
  recordComponentError(): void {
    this.componentErrorCount++;
  }

  totals(): CommandCounts & { componentErrors: number } {
    const out = { runs: 0, refused: 0, errors: 0, componentErrors: this.componentErrorCount };
    for (const c of this.perCommand.values()) {
      out.runs += c.runs;
      out.refused += c.refused;
      out.errors += c.errors;
    }
    return out;
  }

  /** Per-command counts, most used first. */
  commands(): Array<{ name: string } & CommandCounts> {
    return [...this.perCommand.entries()]
      .map(([name, c]) => ({ name, ...c }))
      .sort((a, b) => b.runs - a.runs || a.name.localeCompare(b.name));
  }

  reset(): void {
    this.perCommand.clear();
    this.componentErrorCount = 0;
  }
}

export const botMetrics = new BotMetrics();
