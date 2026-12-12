/** The Anti-nuke section of /docs, with the limits read from the live rules so it can't drift. */
import { ANTINUKE_LIMITS } from "../../services/antiNukeLogic";
import { cmdBlock } from "./shared";
import { docHeading } from "./docsData";

export function antiNukeDocsSection(): string {
  const L = ANTINUKE_LIMITS;
  return `${docHeading("antinuke", "Anti-nuke")}
      <p>Opt-in and off by default. Anti-nuke stops one compromised or rogue staff account from wrecking the server faster than anyone can read the log. It counts channel deletes, role deletes, bans and kicks per account. When one account reaches the limit (default <strong>${L.threshold.default} within ${L.windowSeconds.default} seconds</strong>), Thalor removes that member's dangerous roles (any role with Administrator, Manage Server, Manage Roles, Manage Channels, Manage Webhooks, Ban, Kick or Moderate Members), or times them out if you pick that response, and alerts the log channel. With no log channel set, it DMs the server owner instead. One account triggers it at most once every five minutes.</p>
      <p>The server owner and Thalor are never acted on, and neither are the members and roles on the whitelist (up to ${L.whitelist} of each). Whitelist other bots that delete or ban in bulk. Roles Thalor cannot remove (integration roles, or roles above Thalor's) fall back to a timeout, so move Thalor's role above your staff roles. Changing anti-nuke needs Administrator, and every change is posted to the mod log.</p>
      ${cmdBlock(`/antinuke enable
/antinuke limits threshold:3 window:10
/antinuke action type:Remove their dangerous roles timeout_minutes:60
/antinuke whitelist add user:@member
/antinuke whitelist add role:@Bots
/antinuke status
/antinuke disable`)}
      <p>Thalor needs <b>View Audit Log</b> for this: Discord sends the audit log entries anti-nuke counts only to bots whose role has it. It is not on the invite, so give it to Thalor's role when you turn anti-nuke on; <code>/antinuke status</code> says what is missing. Removing roles uses <b>Manage Roles</b> and timeouts use <b>Moderate Members</b>. Counts are kept in memory for a few seconds; only the settings are stored.</p>`;
}
