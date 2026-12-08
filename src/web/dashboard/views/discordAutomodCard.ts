/**
 * The "Discord AutoMod" card on the Automod settings page: whether Thalor has
 * made Discord-native rules here, with Set up, Sync and Remove. Plain
 * CSRF-protected form posts; Remove needs its tick box, checked again on the
 * server. No inline scripts or styles.
 */
import { escapeHtml as esc } from "../../pages";
import { type GuildContext, csrfField, relTime } from "./layout";
import { pill } from "./moduleKit";

export interface DiscordAutomodCardState {
  /** Thalor holds Manage Server, which Discord's Auto Moderation API requires. */
  botCanManage: boolean;
  active: boolean;
  /** Rules Thalor recorded at its last change. */
  ruleCount: number;
  /** Plain labels of the rule kinds turned on. */
  kinds: string[];
  lastSyncAt: Date | null;
  lastError: string | null;
  /** The outcome of a Set up / Sync / Remove just pressed. */
  result?: { ok: boolean; lines: string[] } | null;
}

const MANAGE_SERVER_STEPS = "Thalor needs the Manage Server permission to create Discord AutoMod rules; Discord's Auto Moderation API requires it. The invite asks for it, so it is missing only if Thalor was added before the invite included it or someone removed it. Give Thalor's role Manage Server in Server Settings → Roles (or open the invite again), then reload this page.";

function button(action: string, ctx: GuildContext, label: string, style: string): string {
  return `<form method="post" action="${esc(action)}">${csrfField(ctx.viewer)}<button class="btn ${style}" type="submit">${esc(label)}</button></form>`;
}

export function discordAutomodCard(ctx: GuildContext, s: DiscordAutomodCardState | null): string {
  if (!s) return "";
  const base = `/dashboard/${esc(ctx.guild.id)}/settings/automod/discord`;
  const state = !s.botCanManage ? pill("Needs Manage Server", "warn")
    : s.active ? pill(`${s.ruleCount} rule${s.ruleCount === 1 ? "" : "s"} active`, "ok") : pill("Not set up", "info");
  const result = s.result
    ? `<div class="notice${s.result.ok ? "" : " bad"}" role="status"><p>${s.result.lines.map(esc).join("<br>")}</p></div>`
    : "";
  const details = s.active
    ? `<p>Turned on: ${s.kinds.map(esc).join("; ") || "none"}.</p>
      <p class="muted">Last change ${relTime(s.lastSyncAt)}.${s.lastError ? ` Last problem: ${esc(s.lastError)}` : ""}</p>`
    : `<p>Set up creates Discord's spam filter, the profanity, sexual content and slur lists, a mention-spam rule with raid protection, an invite-link rule that lets your own invites through, and a rule for your blocked words if you have any. Each blocks the message and alerts your log channel; rules whose automod action is a timeout also time the member out.</p>`;
  const actions = !s.botCanManage
    ? `<p class="field-error">${esc(MANAGE_SERVER_STEPS)}</p>`
    : `<div class="btn-row">
        ${button(`${base}/setup`, ctx, s.active ? "Set up again" : "Set up Discord AutoMod", "")}
        ${s.active ? button(`${base}/sync`, ctx, "Sync with these settings", "ghost") : ""}
      </div>
      ${s.active || s.ruleCount ? `<details class="cancel-gw"><summary class="btn sm ghost">Remove…</summary>
        <form class="confirm-form" method="post" action="${esc(`${base}/remove`)}">
          ${csrfField(ctx.viewer)}
          <label><input type="checkbox" name="confirm" value="yes" required> Delete the Discord AutoMod rules Thalor made. Rules made by people or other apps stay, and Thalor's own automod keeps running.</label>
          <button class="btn sm danger" type="submit">Remove Thalor's rules</button>
        </form>
      </details>` : ""}`;
  return `<section class="panel-card" aria-labelledby="discord-am-h" id="discord-automod" data-discord-automod>
    <h2 id="discord-am-h">Discord AutoMod ${state}</h2>
    <p class="muted">Thalor can also create Discord's own AutoMod rules from the settings on this page. They run inside Discord, so they keep blocking messages even when Thalor is offline. Once they are set up, saving a setting above updates them automatically after a few seconds; Sync does it right away.</p>
    ${result}
    ${details}
    ${actions}
  </section>`;
}
