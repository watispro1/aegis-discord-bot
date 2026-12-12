/**
 * The overview's "Quick toggles" card (dashboard 3.0): the modules with a
 * single on/off switch, each with its state and a switch that posts the same
 * `_toggle=on|off` form the module's own settings page uses (so it goes
 * through the same validation, permission check, CSRF check and audit entry,
 * and works without JavaScript). After the save, the module page opens with
 * the "turned on/off" notice. Modules without one switch link to their page.
 */
import { escapeHtml as esc } from "../../pages";
import type { SettingsSection } from "../validation";
import type { OverviewModel } from "./overviewModules";
import { type GuildContext, csrfField } from "./layout";
import { canToggle, sectionEnabled } from "./settings";

/** Sections on the card, in the order moderators reach for them. */
export const QUICK_TOGGLE_SECTIONS: ReadonlyArray<readonly [SettingsSection, string]> = [
  ["logging", "Logging"],
  ["automod", "Automod"],
  ["escalation", "Escalation"],
  ["verification", "Verification"],
  ["welcome", "Welcome message"],
  ["goodbye", "Goodbye message"],
  ["starboard", "Starboard"],
];

export function quickToggles(ctx: GuildContext, model: OverviewModel): string {
  const s = model.snapshot;
  const base = `/dashboard/${esc(ctx.guild.id)}/settings`;
  if (!s) {
    return `<section class="panel-card qt-card" aria-labelledby="qt-h">
      <h2 id="qt-h">Quick toggles</h2>
      <p class="muted">Module switches show here once Thalor can read this server's settings. <a class="text-link" href="${base}">Open all settings</a></p>
    </section>`;
  }
  const rows = QUICK_TOGGLE_SECTIONS.map(([section, label]) => {
    const on = sectionEnabled(section, s);
    const state =
      on === null
        ? ""
        : `<span class="qt-state" data-state="${on ? "on" : "off"}">${on ? "On" : "Off"}</span>`;
    const name = `<a class="qt-name" href="${base}/${section}">${esc(label)}</a>`;
    const control =
      canToggle(section, s) && on !== null
        ? `<form class="qt-form" method="post" action="${base}/${section}" data-module-toggle>
          ${csrfField(ctx.viewer)}<input type="hidden" name="_toggle" value="${on ? "off" : "on"}">
          <button class="mod-toggle qt-switch" type="submit" role="switch" aria-checked="${on ? "true" : "false"}" aria-label="${esc(label)}: turn ${on ? "off" : "on"} and save"><span class="mod-toggle-track" aria-hidden="true"></span></button>
        </form>`
        : `<a class="btn ghost sm qt-manage" href="${base}/${section}" aria-label="Manage ${esc(label)}">Manage</a>`;
    return `<li class="qt-row">${name}${state}${control}</li>`;
  }).join("");
  return `<section class="panel-card qt-card" aria-labelledby="qt-h">
    <div class="card-head"><h2 id="qt-h">Quick toggles</h2><a class="text-link" href="${base}">All settings&nbsp;&rarr;</a></div>
    <ul class="qt-list">${rows}</ul>
    <p class="faint qt-note">A switch saves at once and opens that module's page.</p>
  </section>`;
}
