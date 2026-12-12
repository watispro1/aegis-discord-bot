/**
 * Site-wide status banner: one line under the header on every public page
 * while /status is not operational (degraded, a major outage or maintenance
 * under way). Rendered on the server, so it shows without JavaScript; the
 * overall state is read at most every BANNER_TTL_MS, so a page view never
 * waits on a fresh status computation.
 */
import type { OverallState } from "./statusData";

/** How long one overall-state reading is reused for the banner. */
export const BANNER_TTL_MS = 30_000;

const COPY: Record<Exclude<OverallState, "operational">, { cls: string; text: string }> = {
  degraded: { cls: "warn", text: "Some parts of Thalor are slower or failing right now." },
  major_outage: { cls: "danger", text: "Thalor is having a major outage right now." },
  maintenance: { cls: "info", text: "Thalor is under maintenance right now." },
};

/** The banner markup for a state, or "" when everything is operational (or the state is unknown). */
export function statusBanner(state: OverallState | null | undefined): string {
  if (!state || state === "operational") return "";
  const copy = COPY[state];
  if (!copy) return "";
  return `<div class="status-banner ${copy.cls}" role="status">
  <div class="wrap status-banner-inner">
    <span class="status-banner-dot" aria-hidden="true"></span>
    <p>${copy.text} <a href="/status">See the status page</a></p>
  </div>
</div>`;
}

/**
 * Caches the overall state for `ttlMs`. A failed or slow read keeps the last
 * known state (or none), so the banner can never break a page.
 */
export function cachedOverallState(
  read: () => Promise<OverallState>,
  ttlMs = BANNER_TTL_MS,
  now: () => number = Date.now,
): () => Promise<OverallState | null> {
  let last: { at: number; state: OverallState | null } | null = null;
  let pending: Promise<OverallState | null> | null = null;
  return async () => {
    if (last && now() - last.at < ttlMs) return last.state;
    if (!pending) {
      const previous = last?.state ?? null;
      pending = read()
        .then(
          (state) => state,
          () => previous,
        )
        .then((state) => {
          last = { at: now(), state };
          pending = null;
          return state;
        });
    }
    return pending;
  };
}
