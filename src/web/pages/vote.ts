/**
 * Public /vote page (Website 1.0.0): how voting for Thalor on top.gg works,
 * what a vote earns, streaks and reminders, with the top.gg vote link. The
 * numbers come from the same config the bot uses (votePerkConfig and the
 * streak constants), so the page cannot drift from /vote in Discord. Static:
 * no per-user data and no database reads.
 */
import {
  DEFAULT_VOTE_COINS,
  votePerkConfig,
  voteUrl,
  type VotePerkConfig,
} from "../../services/topggVotes";
import {
  STREAK_GRACE_MS,
  STREAK_MAX_PERCENT,
  STREAK_STEP_PERCENT,
  VOTE_COOLDOWN_MS,
} from "../../services/topggStreaks";
import { SUPPORT_SERVER_INVITE } from "../layout";
import { type SiteConfig, breadcrumb, escapeHtml as esc, faqBlock, page, safeUrl } from "./shared";

const hours = (ms: number) => Math.round(ms / 3_600_000);

/** The top.gg listing's vote page, or top.gg's search when the application ID is not set. */
export function topggVoteHref(
  appId: string | undefined = process.env.DISCORD_APPLICATION_ID,
): string {
  const id = (appId ?? "").trim();
  return /^\d{5,25}$/.test(id) ? voteUrl(id) : "https://top.gg/search?q=Thalor";
}

export function renderVote(
  cfg: SiteConfig,
  perk: VotePerkConfig = votePerkConfig(),
  voteHref: string = topggVoteHref(),
): string {
  const on = perk.coins > 0;
  const weekend = perk.coins * perk.weekendMultiplier;
  const maxStreakCoins = Math.round(perk.coins * (1 + STREAK_MAX_PERCENT / 100));
  const support = safeUrl(cfg.supportUrl || SUPPORT_SERVER_INVITE);
  const href = safeUrl(voteHref);
  const cooldown = hours(VOTE_COOLDOWN_MS);
  const grace = hours(STREAK_GRACE_MS);

  const faqs = [
    {
      q: "How often can I vote?",
      a: `<p>top.gg allows one vote every ${cooldown} hours. <code>/vote</code> in Discord shows exactly when you can vote again.</p>`,
    },
    {
      q: "Where do the coins go?",
      a: on
        ? `<p>Into the economy of the server where you press <strong>Claim here</strong> on <code>/vote</code>. The server's economy and its vote bonus must be on (staff control it with <code>/economy config vote_bonus</code>). An unclaimed bonus waits for you; a newer vote replaces it rather than stacking.</p>`
        : `<p>Vote bonuses are turned off on this copy of Thalor, so a vote earns no coins. Voting still helps more servers find Thalor.</p>`,
    },
    {
      q: "What counts as a streak?",
      a: `<p>A vote within ${grace} hours of being able to vote again continues your streak; a later one starts it again at 1. Each vote in a row after the first adds ${STREAK_STEP_PERCENT}% of the base bonus, up to +${STREAK_MAX_PERCENT}%.</p>`,
    },
    {
      q: "Can I get a reminder?",
      a: `<p>Yes. Run <code>/vote reminder:on</code> and Thalor DMs you when you can vote again. <code>/vote reminder:off</code> stops it. Your DMs need to be open to the bot.</p>`,
    },
    {
      q: "Does voting share my data?",
      a: `<p>top.gg tells Thalor your Discord user ID and whether it was a weekend vote. Thalor keeps your vote count, streak and last vote time to show them on <code>/vote</code>. See the <a href="/privacy">privacy policy</a>.</p>`,
    },
  ];

  const body = `
<div class="wrap vote-page">
  ${breadcrumb("Vote")}
  <div class="page-head vote-hero">
    <div>
      <p class="eyebrow">top.gg</p>
      <h1>Vote for Thalor</h1>
      <p class="lead">A vote on top.gg helps more servers find Thalor.${on ? ` Each one also earns you ${perk.coins.toLocaleString("en-US")} coins in a server's economy${perk.weekendMultiplier > 1 ? ` (${weekend.toLocaleString("en-US")} on top.gg weekends)` : ""}, plus a streak bonus.` : ""}</p>
      <div class="btn-row">
        <a class="btn" href="${href}" rel="noopener noreferrer">Vote on top.gg</a>
        <a class="btn ghost" href="/commands#cmd-vote">The /vote command</a>
      </div>
    </div>
    <aside class="vote-card" aria-labelledby="vote-card-h">
      <h2 id="vote-card-h">At a glance</h2>
      <dl>
        <dt>Vote every</dt><dd>${cooldown} hours</dd>
        <dt>Bonus</dt><dd>${on ? `${perk.coins.toLocaleString("en-US")} coins` : "Off on this copy"}</dd>
        ${on && perk.weekendMultiplier > 1 ? `<dt>Weekends</dt><dd>×${perk.weekendMultiplier} (${weekend.toLocaleString("en-US")} coins)</dd>` : ""}
        <dt>Streak</dt><dd>+${STREAK_STEP_PERCENT}% a vote, up to +${STREAK_MAX_PERCENT}%${on ? ` (${maxStreakCoins.toLocaleString("en-US")} coins)` : ""}</dd>
        <dt>Reminders</dt><dd><code>/vote reminder:on</code></dd>
      </dl>
    </aside>
  </div>

  <section aria-labelledby="vote-how-h">
    <h2 id="vote-how-h">How it works</h2>
    <ol class="vote-steps">
      <li><strong>Vote on top.gg.</strong> Use the button above or the <strong>Vote on top.gg</strong> button on <code>/vote</code>.</li>
      <li><strong>Thalor hears about it.</strong> top.gg tells Thalor within a few seconds and Thalor DMs you a thank-you.</li>
      <li><strong>Claim your bonus.</strong> Run <code>/vote</code> in a server and press <strong>Claim here</strong>. Only you can press it, and it pays once.</li>
    </ol>
  </section>

  <section aria-labelledby="vote-perks-h">
    <h2 id="vote-perks-h">What a vote gets you</h2>
    <ul class="vote-perks">
      <li><h3>Coins</h3><p>${on ? `${perk.coins.toLocaleString("en-US")} coins a vote, claimed in the server you choose.` : "Turned off on this copy of Thalor."}</p></li>
      <li><h3>Streaks</h3><p>Vote again within ${grace} hours of the cooldown ending to keep your streak; your best streak is kept.</p></li>
      <li><h3>Reminders</h3><p>A DM when you can vote again, so you never lose a streak by forgetting.</p></li>
      <li><h3>A better Thalor</h3><p>Votes bring new servers, and new servers bring the feedback that shapes what's next.</p></li>
    </ul>
  </section>

  <section aria-labelledby="vote-faq-h">
    <h2 id="vote-faq-h">Questions</h2>
    ${faqBlock(faqs)}
    <p class="faint">Something not adding up? Ask in the <a href="${support}" rel="noopener noreferrer">support server</a>.</p>
  </section>
</div>`;

  return page(cfg, {
    title: "Vote for Thalor on top.gg",
    description: `Vote for Thalor on top.gg every ${cooldown} hours${on ? `, earn ${esc(String(perk.coins || DEFAULT_VOTE_COINS))} coins a vote and keep a streak` : ""}, with optional DM reminders.`,
    path: "/vote",
    body,
    faqs,
  });
}
