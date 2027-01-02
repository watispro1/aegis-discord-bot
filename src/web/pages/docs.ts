import { DOCS_EDIT_URL, FRAMEWORK_SITE_URL, FRAMEWORK_URL, REPO_URL, SUPPORT_SERVER_INVITE } from "../layout";
import { faqs } from "../content";
import { type SiteConfig, breadcrumb, cmdBlock, escapeHtml, faqBlock, fmtNum, page, safeUrl, statStrip } from "./shared";
import { icon, iconSprite, type IconId } from "./icons";
import { economyDocsSection } from "./docsEconomy";
import { antiNukeDocsSection } from "./docsAntiNuke";
import { needHelp, sideHelp } from "./helpBlock";
import { PREMIUM_PRICE_LABEL, premiumBenefitLines } from "../../config/premium";
import { MESSAGE_CACHE_PER_CHANNEL, MESSAGE_LIFETIME_SECONDS } from "../../bot/cacheOptions";
import { HOW_TO_SUBSCRIBE_HTML, WEB_REFUND_DAYS } from "./billingCopy";
import { DOC_GROUPS, SUBCOMMAND_CHECKS, botPermissionTable, docAnchors, docHeading, docToc, linkCommandsInHtml, permissionTable } from "./docsData";

export function renderDocs(cfg: SiteConfig): string {
  const toc = docToc();

  const article = linkCommandsInHtml(`
    <article class="prose docs-prose" id="docs-article">
      ${docHeading("quickstart", "Set up Thalor")}
      <p>About ten minutes from invite to a working setup. Each step links to the guide with the details.</p>
      <ol class="setup-steps">
        <li><strong>Invite Thalor.</strong> Use the <a href="${safeUrl(cfg.inviteUrl)}">Add to Discord</a> link. It asks for the <code>bot</code> and <code>applications.commands</code> scopes and only the permissions the commands use, never Administrator (the list is under <a href="#permissions">Permissions</a>). Slash commands appear once it joins.</li>
        <li><strong>Move the Thalor role up.</strong> In <strong>Server Settings &rarr; Roles</strong>, drag the Thalor role above every role it should moderate or hand out: the roles of members it may time out, kick or ban, the verified role, the welcome role and role-panel roles.</li>
        <li><strong>Let Thalor see its channels.</strong> Thalor needs <strong>View Channel</strong> in every channel it posts to or watches: the log channel, welcome, verification, tickets, starboard, suggestions and announcements. Channels it cannot see are hidden from it by Discord; see <a href="#hidden-channels">Hidden channels</a>.</li>
        <li><strong>Pick a log channel</strong> so every action is recorded: <code>/logging channel</code>, then <code>/logging test</code>. See <a href="#logging">Logging</a>.</li>
        <li><strong>Choose your protection.</strong> Look at a preset with <code>/preset view</code> and apply it with <code>/preset apply</code> (Administrator only), or turn on individual <a href="#automod">automod</a> filters. Exempt staff roles first.</li>
        <li><strong>Optional:</strong> warning <a href="#escalation">escalation</a>, <a href="#tickets">tickets</a>, <a href="#verification">verification</a> and the <a href="#community">community tools</a>.</li>
        <li><strong>Check it.</strong> <code>/diagnostics</code> lists the permissions Thalor is missing, whether the log and welcome channels are set and visible to it, whether the welcome role sits below its role, and which automod filters are on.</li>
      </ol>
      ${cmdBlock(`/logging channel channel:#mod-log
/logging test
/automod exempt addrole role:@Staff
/preset view type:Standard Community
/preset apply type:Standard Community
/diagnostics`)}
      <div class="callout"><p>If commands do not show up, restart your Discord client. If they still do not, Thalor was probably invited without the <code>applications.commands</code> scope; invite it again with the link above.</p></div>

      ${docHeading("dashboard", "Web dashboard")}
      <p>The dashboard at <a href="/dashboard">/dashboard</a> covers the day-to-day jobs without slash commands. Log in with Discord; it lists the servers where you are the owner or have <strong>Manage Server</strong> or <strong>Administrator</strong>, and checks that again on every page.</p>
      <ul>
        <li><strong>Overview</strong>: counts for the server at a glance.</li>
        <li><strong>Cases</strong>: cases and warnings filtered by type, member or moderator; edit a reason, or revoke one (revoking a ban can also unban).</li>
        <li><strong>Appeals</strong>: read and decide ban appeals (needs Ban Members).</li>
        <li><strong>Panels</strong>: post or re-post the ticket, verification and role panels.</li>
        <li><strong>Settings</strong>: logging, escalation, automod, welcome, tickets, verification and starboard.</li>
        <li><strong>Activity</strong>: who changed what in the dashboard, kept for 180 days.</li>
      </ul>
      <p>In Discord, <code>/dashboard</code> shows a private summary for the server (members, active automod filters, open tickets, pending suggestions, warnings and cases). Dashboard changes have their own <a href="/dashboard/changelog">changelog</a>.</p>

      ${docHeading("moderation", "Moderation and cases")}
      <p>Timeout, kick and ban check that both you and Thalor rank above the member, then ask you to confirm. Warn checks that you outrank the member and applies straight away. Add <code>silent:true</code> to skip the DM to the member. On warn, timeout and ban the <code>reason</code> option suggests presets (Spam, NSFW, Harassment, Advertising, Raiding, Other) but takes any text, and <code>proof</code> attaches a screenshot to the case. Warn, timeout and ban show an Undo button for five minutes; it reverses the action and marks the case revoked. <code>/timeout</code> takes a preset <code>duration</code> or any <code>custom_duration</code> up to 28 days (<code>90m</code>, <code>1d 12h</code>, <code>2 weeks</code>). <code>/ban duration:</code> makes a temporary ban (one minute to a year) that Thalor lifts automatically; leave it empty for a permanent ban. A new ban, <code>/unban</code> or an approved appeal cancels a pending automatic unban, and a ban made again outside Thalor is never lifted by an old timer. On <code>/ban</code>, <code>silent:true</code> sends no DMs at all, including the appeal code, which is shown to you instead. Timeout and ban check role positions again when you press Confirm. For raid response, <code>/massban</code> bans up to 50 accounts by ID at once with confirmation and hierarchy validation.</p>
      ${cmdBlock(`/warn user:@member reason:Spam severity:Low
/timeout user:@member duration:1 hour reason:Arguing with staff proof:screenshot.png
/kick user:@member reason:Alt account
/ban user:@member reason:Raid account delete_messages:1
/massban user_ids:123456789012345678 reason:Raid cleanup delete_messages:1
/ban user:@member reason:Cooling off duration:7d
/unban user_id:123456789012345678`)}
      ${docHeading("cases", "Cases and warnings", 3)}
      <p>Every action creates a case. <code>/case user</code> pages through a member's cases five at a time. Wherever a command takes a <code>case_id</code>, start typing and Thalor suggests the server's recent cases (only to staff with Moderate Members). <code>/case delete</code> needs Administrator, shows the case and asks you to confirm; it removes the record and posts to the log channel, but does not undo the action itself. <code>/case export</code> (Manage Server) sends up to 5,000 cases as a JSON file.</p>
      <p><code>/warnings</code> lists a member's active warnings five per page, newest first, with each warning's ID; pass that ID to <code>/case edit</code> to change its reason. Only you see the list unless you set <code>ephemeral:false</code>. <code>/clearwarnings</code> shows how many warning records it will delete, active and revoked, and asks you to confirm, then logs a case. You cannot clear your own warnings, and for members still in the server you must outrank them; members who have left can be cleared by any moderator.</p>
      ${cmdBlock(`/case user user:@member
/case view case_id:65f0c0ffee0000000000abcd
/case edit case_id:65f0c0ffee0000000000abcd reason:Updated reason
/warnings user:@member
/clearwarnings user:@member
/infractions user:@member
/note add user:@member`)}
      ${docHeading("escalation", "Escalation", 3)}
      <p>Escalation rules act automatically when a member reaches a warning count. Timeout durations are in minutes. Set an expiry and warnings older than that many days stop counting; revoked warnings never count. <code>/escalation clear</code> lists the thresholds and asks before removing them all.</p>
      ${cmdBlock(`/escalation add warnings:3 action:Timeout duration:60
/escalation add warnings:5 action:Ban
/escalation expiry days:30
/escalation toggle enabled:true`)}
      ${docHeading("channel-tools", "Purge, lock and slowmode", 3)}
      <p><code>/purge</code> can combine a filter with <code>user</code> and <code>keyword</code>, leaves pinned messages alone, and reports how many were deleted and how many were skipped for being older than 14 days. <code>/lock server</code> and <code>/lock category</code> skip channels Thalor cannot see. A lock only changes @everyone&rsquo;s <strong>Send Messages</strong> override, so Thalor needs <strong>Manage Roles</strong> (called <em>Manage Permissions</em> in a channel&rsquo;s settings) plus View Channel and Send Messages there, not Manage Channels; <code>/slowmode</code> edits the channel itself and needs <strong>Manage Channels</strong>. Members running <code>/lock</code> need Manage Channels.</p>
      ${cmdBlock(`/purge amount:50 filter:Bot messages only
/purge amount:200 filter:Messages with links user:@member
/lock channel channel:#general duration_minutes:15 message:Back in 15 minutes
/lock category category:Events duration_minutes:30
/lock unlock channel:#general
/slowmode custom seconds:10`)}

      ${docHeading("automod", "Automod")}
      <p>Five filters: blocked words, links, mentions, spam rate and caps. Each one is toggled separately and has its own action (delete, delete and warn, or delete and timeout). Exempt your staff roles before turning filters on. An exemption covers every rule unless you pick one with <code>rule:</code> (for example, allow links in #links but keep the other filters there); <code>/automod status</code> lists per-rule exemptions, and saving the dashboard's Automod page keeps them.</p>
      ${cmdBlock(`/automod status
/automod exempt addrole role:@Staff
/automod exempt addchannel channel:#links rule:Links
/automod words add word:free nitro
/automod words action action:Delete and warn
/automod mentions limit count:5
/automod spam limit max:6 window:5
/automod caps limit percent:70`)}

      ${antiNukeDocsSection()}

      ${docHeading("trustscore", "Trust score")}
      <p><code>/trust user user:@member</code> returns a score from 0 to 100 and shows how it was reached; only you see the reply. The table below describes the original v1 factors; <code>/trust user</code> lists the exact factors and points for each member.</p>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Part</th><th>Points</th><th>How</th></tr></thead>
          <tbody>
            <tr><td>Account age</td><td>0 to 25</td><td>Scales up to two years old.</td></tr>
            <tr><td>Time in server</td><td>0 to 25</td><td>Scales up to one year.</td></tr>
            <tr><td>Long-tenure bonus</td><td>0, 6, 12 or 20</td><td>At 180 days, one year and two years in the server.</td></tr>
            <tr><td>Warnings</td><td>0 to &minus;30</td><td>&minus;5 per active warning.</td></tr>
            <tr><td>Infractions</td><td>0 to &minus;20</td><td>&minus;4 per timeout, kick or ban that was not undone.</td></tr>
            <tr><td>Message count</td><td>0, 2, 4, 7 or 10</td><td>At 10, 50, 250 and 1,000 messages in the server.</td></tr>
            <tr><td>Recent activity</td><td>0, 2 or 5</td><td>Active in the last 30 days or the last 7.</td></tr>
          </tbody>
        </table>
      </div>
      <p>The reply opens with a short list of why, biggest factor first. Thalor keeps only a message count and last-active time per member for this, never message content. The total is clamped to 0&ndash;100. 80 and up is <em>trusted</em>, 60 <em>established</em>, 40 <em>neutral</em>, 20 <em>low trust</em>, below 20 <em>high risk</em>.</p>

      ${docHeading("modmail", "ModMail")}
      <p>Members DM Thalor to reach your staff. If they share one server with ModMail on, a private thread (or a forum post) opens in your staff channel; if they share several, Thalor asks which server. Each member has at most one open conversation per server, and DMs are rate-limited.</p>
      <p>Staff answer with <code>/modmail reply</code>, the <b>Reply</b> / <b>Reply anonymously</b> buttons, a saved snippet (<code>/modmail snippet use</code>), or by starting a thread message with the relay prefix (default <code>=</code>). Ordinary thread chat is never sent to the member. <code>/modmail close</code> tells the member, locks the thread, posts a summary to the mod log and keeps the transcript on the dashboard for 90 days (180 days on Premium servers). ModMail never pings anyone except the optional staff-role ping when a conversation opens.</p>
      ${cmdBlock(`/modmail setup channel:#modmail role:@Staff
/modmail reply message:Thanks, looking into it anonymous:true
/modmail close reason:Resolved
/modmail block user:@member`)}
      <p>Thalor needs <b>Create Private Threads</b>, <b>Send Messages in Threads</b> and <b>Manage Threads</b> in the staff channel. Staff see private threads when they have Manage Threads there or are pinged in.</p>

      ${docHeading("digest", "Weekly staff digest")}
      <p>Opt-in. <code>/digest setup</code> picks a channel (default: the mod log), a day, an hour and a time zone (default UTC). Each week Thalor posts cases by type and moderator, joins and leaves, automod hits, incidents, the change in low-trust members, open tickets, appeals and ModMail, and the lowest-trust members (named, never pinged). It posts at most once per server per week, even across restarts. <code>/digest preview</code> shows it now, only to you.</p>

      ${docHeading("appeal", "Ban appeals")}
      <p>Every ban that can DM the member sends them a code like <code>AGS-K7X2</code> with instructions. Since they are no longer in your server, they run the submit command from any other server Thalor is in; the DM tells them this.</p>
      ${cmdBlock(`/appeal submit code:AGS-K7X2
/appeal list status:Pending
/appeal view code:AGS-K7X2
/appeal review code:AGS-K7X2 decision:Approve note:Account secured`)}
      <p>Approving lifts the ban and DMs the member. Reviewing needs Ban Members; submitting does not. Appeals can also be decided on the dashboard's Appeals page.</p>

      ${docHeading("watchlist", "Watchlist")}
      <p>Adds a member to a private watch. You get DMs for the events you picked. Add <code>alert_channel</code> to also post them in a staff channel; the member is never told. An alert only goes to a watcher who is still in the server, still has Moderate Members and, for messages and voice, can view that channel right now; otherwise it is skipped. When the event happened in a private channel, the staff-channel copy leaves out the message text and link (the watcher's DM keeps them).</p>
      ${cmdBlock(`/watchlist add user:@member duration:7 Days events:All Events reason:Alt of a banned user
/watchlist add user:@member events:First Message of the Day + Voice Joins alert_channel:#mod-alerts
/watchlist list
/watchlist info user:@member
/watchlist remove user:@member`)}

      ${docHeading("modreport", "Mod reports")}
      ${cmdBlock(`/modreport period:Last 24 Hours
/modreport period:Last 7 Days ephemeral:false
/modstats period:Last 30 days`)}
      <p>The report has four views (overview, top offenders, staff, automod) behind buttons on the reply.</p>

      ${docHeading("logging", "Logging")}
      ${cmdBlock(`/logging channel channel:#mod-log
/logging status
/logging test
/logging toggle enabled:false`)}
      <p>Logs are posted to your channel and not stored anywhere else. If Thalor loses sight of the log channel, entries are skipped and <code>/diagnostics</code> says so.</p>
      <p>Edit and delete logs can show a message's old text only while Thalor still remembers it: the last ${MESSAGE_CACHE_PER_CHANNEL} messages in each channel, for about ${Math.round(MESSAGE_LIFETIME_SECONDS / 60)} minutes. Older ones are logged as not cached, with the author, channel and time.</p>

      ${docHeading("tickets", "Tickets")}
      ${cmdBlock(`/ticket setup channel:#support staff_role:@Staff
/ticket claim
/ticket add user:@member
/ticket transcript
/ticket close reason:Solved
/ticket settings log_channel:#ticket-logs autoclose_hours:48`)}
      <p>Members can have one open ticket at a time. Thalor needs Manage Channels in the category where tickets are created. <code>/ticket setup</code> and changing <code>/ticket settings</code> need Manage Channels.</p>
      <p>Staff can press <strong>Claim</strong> on the ticket to show who is handling it. When a ticket closes, Thalor builds an HTML transcript, posts it to the ticket log channel if you set one, and DMs it to the member who opened the ticket. Tickets with no messages for 48 hours close on their own; change that with <code>autoclose_hours</code>, or set it to <code>0</code> to turn it off.</p>
      <p>A ticket channel Thalor cannot see is never closed, by hand or automatically: Thalor could not post the notice, build the transcript or delete the channel. The automatic check waits a full window and tries again; give Thalor View Channel there to close it.</p>

      ${docHeading("verification", "Verification")}
      ${cmdBlock(`/verify setup channel:#verify verified_role:@Member type:One-Click Button
/verify info
/verify user target:@member
/verify autokick minutes:30
/verify disable`)}
      <p>Set your other channels so that only the verified role can see them. The Thalor role has to sit above the verified role to grant it, and the verified role must be below your own highest role (the server owner is exempt).</p>
      <p>CAPTCHA mode asks a small math question in a pop-up form before granting the role. Auto-kick is off by default; with <code>/verify autokick</code> (needs Kick Members) or the <code>kick_unverified_minutes</code> option on setup, members who have not verified in time are kicked, even if the bot restarted in between. <code>/verify user</code> verifies someone by hand and needs Manage Roles.</p>

      ${docHeading("community", "Community tools")}
      <p>Starboard, polls, giveaways, suggestions, welcome messages, role panels and auto-replies.</p>
      ${docHeading("starboard", "Starboard", 3)}
      ${cmdBlock(`/starboard setup channel:#starboard
/starboard threshold count:5
/starboard emoji emoji:⭐
/starboard selfstar allowed:false
/starboard ignore action:add channel:#staff
/starboard top period:Past 7 days`)}
      <p>Images Discord flags as explicit, gore or self-harm are left off starboard posts, ModMail relays and ticket transcripts unless the channel is age-restricted; a note says what was hidden. If Discord flags an image after it reached the starboard, Thalor edits the post to remove it. <code>/config media-safety</code> (or the dashboard's Starboard page) turns this off or shows a spoilered link instead. Spoiler mode treats all three kinds the same. Files sent with a slash command option, and deleted messages Thalor had not cached, carry no flags, so they are not checked.</p>
      ${docHeading("polls-giveaways", "Polls and giveaways", 3)}
      ${cmdBlock(`/giveaway start prize:Nitro duration:24h winners:1 booster_multiplier:2
/giveaway reroll message_id:123456789012345678
/poll question:Next game night? option1:Friday option2:Saturday duration:24 Hours (1 Day) multiselect:true anonymous:true`)}
      <p>Server boosters get extra entries when <code>booster_multiplier</code> is above 1. <code>duration</code> takes <code>30m</code>, <code>2h</code>, <code>1d 12h</code> or <code>3 days</code> (10 seconds to 30 days). For <code>end</code> and <code>reroll</code>, start typing in <code>message_id</code> to pick the giveaway by prize, or paste its message ID or link. Pressing Enter twice only enters you once. Ended giveaways have a Reroll button for the host and moderators with Manage Server; rerolls skip people who already won, and two rerolls pressed at once draw only once. Timed polls close on their own, even across restarts, and post the results.</p>
      ${docHeading("suggestions", "Suggestions", 3)}
      ${cmdBlock(`/suggest setup channel:#suggestions
/suggest submit
/suggest approve id:5d0c8a1e-7b3f-4c2e-9a61-2f4b8e9d1c70 reason:Doing it`)}
      <p><code>/suggest setup</code> takes a text or announcement channel and checks that Thalor can view, send and embed links there. For approve, deny, consider and info, start typing in <code>id</code> to pick a suggestion by its title. Each suggestion post shows its ID in the footer. The post has Approve, Deny and Consider buttons for staff with Manage Server; each asks for an optional reason, and the author gets a DM when the status changes.</p>
      ${docHeading("welcome", "Welcome messages", 3)}
      ${cmdBlock(`/welcome channel channel:#welcome
/welcome message
/welcome preview
/welcome toggle enabled:true`)}
      <p><code>/welcome message</code> opens a form and <code>/welcome preview</code> shows the result. Placeholders: <code>{user}</code>, <code>{username}</code>, <code>{server}</code>, <code>{count}</code> (<code>{member_count}</code> also works).</p>
      ${docHeading("role-panels", "Role panels", 3)}
      ${cmdBlock(`/rolepanel create channel:#roles role1:@Events role2:@Updates
/rolepanel create channel:#colors role1:@Red role2:@Blue style:Dropdown menu exclusive:true required_role:@Member
/rolepanel list
/rolepanel delete id:panel-id`)}
      <p>A panel offers up to three roles as buttons or a dropdown menu. With <code>exclusive:true</code> a member can hold only one role from the panel, and <code>required_role</code> limits the panel to members who already have that role. Creating and deleting panels needs Manage Roles, and the Thalor role must sit above every role on the panel. Each role on a panel must also be below your own highest role (the server owner is exempt), since anyone, you included, can take it by clicking.</p>
      ${docHeading("autoresponder", "Auto-responder", 3)}
      ${cmdBlock(`/autoresponder add trigger:how do i verify response:Read the pinned message in {channel} match_type:Contains Keyword
/autoresponder list
/autoresponder remove id:ar-…`)}
      <p>Thalor replies in the channel when a member's message contains, starts with or exactly matches the trigger, ignoring case. Bots are ignored. Adding and removing needs Manage Server; the <code>id</code> option on remove suggests your triggers as you type, and a trigger that already exists with the same match type is refused. Triggers can be up to 100 characters and responses up to 2,000. Placeholders: <code>{user}</code>, <code>{username}</code>, <code>{tag}</code>, <code>{user_id}</code>, <code>{server}</code>, <code>{server_id}</code>, <code>{channel}</code>, <code>{channel_id}</code>, <code>{member_count}</code>.</p>

      ${economyDocsSection()}

      ${docHeading("automation", "Reminders and schedules")}
      ${cmdBlock(`/remindme set reminder:Review appeals duration:2h
/remindme set reminder:Stand-up notes duration:1d repeat:Daily
/remindme list
/remindme cancel id:(pick from the list)
/automation message in:1d channel:#announcements message:Event starts in an hour
/automation repeat interval:7d channel:#general message:Weekly thread is up
/automation list
/automation cancel id:(from /automation list)`)}
      <p>Durations use <code>30s</code>, <code>10m</code>, <code>2h</code>, <code>1d</code> (<code>/remindme</code> also takes <code>1w</code> and goes up to a year). Reminders, scheduled tasks and <code>/lock</code> auto-unlocks are restored after a restart. A <code>/remindme</code> reminder can repeat daily or weekly, and the DM has Snooze buttons for 10 minutes or 1 hour.</p>

      ${docHeading("permissions", "Permissions")}
      <p>Who can run what. Discord hides these commands from members without the permission; Thalor checks again when the command runs.</p>
      ${permissionTable()}
      <h3 id="permissions-subcommands">Checked inside a subcommand</h3>
      <p>Some subcommands ask for more than their command does:</p>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Subcommand</th><th>Needs</th></tr></thead>
          <tbody>
            ${SUBCOMMAND_CHECKS.map(r => `<tr><td><code class="inline">${escapeHtml(r.command)}</code></td><td>${escapeHtml(r.permission)}</td></tr>`).join("\n            ")}
          </tbody>
        </table>
      </div>
      <h3 id="permissions-bot">What Thalor needs</h3>
      <p>The invite link asks for exactly these, built from the commands' own declarations. Administrator is never requested. Thalor checks the ones a command needs before it runs, and the ones only a subcommand, button or background feature uses when that part runs, and tells you which are missing. A lock (<code>/lock</code>, Incident Mode) needs <strong>Manage Roles</strong>, not Manage Channels.</p>
      ${botPermissionTable()}

      ${docHeading("hidden-channels", "Hidden channels")}
      <p>From November 16, 2026 Discord hides channel details from bots that lack <strong>View Channel</strong> there: the channel arrives with the placeholder name <code>___hidden___</code>, the <code>CHANNEL_OBFUSCATED</code> flag and stand-in permissions. Thalor recognises such channels by that flag (a real channel that happens to be called <code>___hidden___</code> is treated normally) and then:</p>
      <ul>
        <li>leaves them out of channel pickers and channel counts (<code>/serverinfo</code>, <code>/dashboard</code>, <code>/about</code>, the web dashboard);</li>
        <li>never posts to them, and never edits their permissions: <code>/lock server</code> and <code>/lock category</code> skip them, and <code>/lock</code>, <code>/slowmode</code>, auto-unlocks and ticket member changes refuse them;</li>
        <li>keeps tickets in them open rather than closing them blind (see <a href="#tickets">Tickets</a>);</li>
        <li>tells you, wherever a saved channel has become hidden: "Thalor can't see this channel. Give Thalor the View Channel permission there." This shows in <code>/diagnostics</code>, in command replies, and on the dashboard's Settings and Panels pages.</li>
      </ul>
      <p><strong>To fix it:</strong> open the channel's (or its category's) <strong>Edit Channel &rarr; Permissions</strong>, add the Thalor role, and allow <strong>View Channel</strong>, plus Send Messages and Embed Links where Thalor posts. Then run <code>/diagnostics</code> again.</p>

      ${docHeading("configuration", "Configuration and presets")}
      ${cmdBlock(`/config view
/config logging channel:#mod-log enabled:true
/config welcome channel:#welcome enabled:true
/preset view type:Gaming Hub`)}
      <p>Presets (Casual Server, Standard Community, Gaming Hub, Strict Security) apply a bundle of automod and escalation settings in one go. Run <code>/preset view</code> to see what one changes before applying it; applying needs Administrator. Most settings can also be changed on the dashboard's Settings page.</p>

      ${docHeading("premium", "Thalor Premium")}
      <p>Every command is free. Thalor Premium is an optional ${escapeHtml(PREMIUM_PRICE_LABEL)} subscription per server that raises some limits and adds a badge. It never unlocks a command. Anyone in the server can buy it, and it covers the whole server.</p>
      <ul>
        ${premiumBenefitLines().map(l => `<li>${escapeHtml(l)}</li>`).join("\n        ")}
      </ul>
      <p><strong>Two ways to buy it.</strong> ${HOW_TO_SUBSCRIBE_HTML} Or pay on the website: open the server on the <a href="/dashboard">dashboard</a>, go to its Premium page and press <strong>Pay on the website</strong>. Stripe handles the payment, and Thalor never sees or stores card details.</p>
      <p><strong>Managing it.</strong> A Discord subscription is managed in Discord's <strong>User Settings &rarr; Subscriptions</strong>. A website subscription is managed from the server's Premium page with <strong>Manage billing</strong>, where the buyer can change the card, download invoices or cancel. Cancelling keeps Premium on until the end of the month already paid for. Website payments can be refunded within ${WEB_REFUND_DAYS} days through the support server; Discord handles refunds for Discord subscriptions. See the <a href="/premium">Premium page</a> and the <a href="/refunds">refund policy</a>.</p>

      ${docHeading("self-hosting", "Self-hosting")}
      <p>The <a href="${REPO_URL}" rel="noopener noreferrer">source code</a> is public to read, but it is not open source: the licence is proprietary and all rights are reserved, so running your own copy needs written permission from the maintainer (see the <a href="/terms#source">terms</a>). If you want to build a bot of your own like Thalor, start from <a href="${FRAMEWORK_URL}" rel="noopener noreferrer">djs-plugin</a>, the MIT-licensed plugin framework Thalor runs on (its guides are on the <a href="${FRAMEWORK_SITE_URL}" rel="noopener noreferrer">framework website</a>). If you have been given permission to run Thalor itself, this is what it takes.</p>
      <ul>
        <li>Node.js 22 or newer (CI and the Docker image use 22) and a MongoDB database. Despite the old AegisDeno name, it does not run on Deno.</li>
        <li>A Discord application with a bot user. Copy its token and application ID, and turn on the Server Members and Message Content intents under <strong>Bot</strong> in the Developer Portal; the bot asks for both when it connects. The Presence intent is not needed.</li>
      </ul>
      ${cmdBlock(`git clone ${REPO_URL}.git   # running a copy needs written permission
cd aegis-discord-bot
npm ci
cp .env.example .env    # set DISCORD_TOKEN, DISCORD_APPLICATION_ID, MONGO_URI
npm run dev             # or: npm run build && npm start`)}
      <p>Slash commands are registered every time the bot starts. Set <code>DISCORD_TEST_GUILD_ID</code> to register them to one server while testing, and <code>DISCORD_OWNER_ID</code> to your own user ID for the developer commands. The website is served by the same process on <code>PORT</code> (3000 by default). Set <code>SITE_URL</code> to the public address so canonical links, social previews and the sitemap are correct.</p>
      <p>The web dashboard stays off until <code>DISCORD_CLIENT_SECRET</code> and <code>DASHBOARD_SESSION_SECRET</code> are both set; <code>DASHBOARD_REDIRECT_URI</code> must match a redirect added under OAuth2 in the Developer Portal. MongoDB is the only database (the experimental AegisDB mirror was removed in 4.9.0, so its <code>AEGIS_DB_*</code> settings do nothing). <code>npm start</code> and the Docker image cap the heap at 192 MB (<code>--max-old-space-size=192</code>), which suits a 256 MB host; start with <code>node dist/main.js</code> yourself and you need to pass that flag. One process handles up to about 2,500 servers: Discord requires sharding above that and Thalor does not start shards yet, so a bigger bot needs a <code>ShardingManager</code> first. <code>METRICS_SECRET</code> turns on a private <code>/metrics</code> endpoint with server, command and error counts. Premium is sold only when it is configured: <code>DISCORD_PREMIUM_SKU_ID</code> for Discord subscriptions, and the four <code>STRIPE_*</code> settings for the website checkout. <code>DEPLOYMENT.md</code> in the repository covers deploying to FadeHost, and <code>CONTRIBUTING.md</code> covers the tests and the pull request rules.</p>

      ${docHeading("data", "Data and storage")}
      <p>Settings, cases, warnings, tickets, appeals and the other records Thalor needs are stored in MongoDB, keyed by server ID. Warnings, cases and staff notes are deleted automatically after one year, and the dashboard's Activity log after 180 days. Economy transactions are deleted after 90 days; balances, shop items and inventories stay until staff reset or remove them. Log entries and ticket transcripts are posted to your channels rather than kept in the database. Removing Thalor does not delete a server's records on its own. The <a href="/privacy#stored">privacy policy</a> lists every kind of record and how long it is kept.</p>

      ${docHeading("faq", "FAQ")}
      ${faqBlock(faqs)}

      ${docHeading("troubleshooting", "Troubleshooting")}
      <p>The <a href="/troubleshooting">troubleshooting page</a> has step-by-step fixes. The usual ones:</p>
      <ul>
        <li><a href="/troubleshooting#cat-hierarchy">Missing Permissions on ban, timeout or roles</a>: role order, or a channel Thalor cannot see.</li>
        <li><a href="/troubleshooting#cat-commands">Commands not showing up or failing</a>.</li>
        <li><a href="/troubleshooting#cat-automod">Automod not acting, or acting on staff</a>.</li>
        <li><a href="/troubleshooting#cat-tickets">Tickets and verification</a>.</li>
        <li><a href="/troubleshooting#cat-automation">Reminders and welcome messages</a>.</li>
        <li><a href="/troubleshooting#cat-hosting">Self-hosting</a>.</li>
      </ul>
      <p>Still stuck? Run <code>/diagnostics</code> and include its output when you ask in the <a href="${safeUrl(cfg.supportUrl || SUPPORT_SERVER_INVITE)}" rel="noopener noreferrer">support server</a>.</p>
      ${needHelp(cfg)}

      <nav class="doc-pager" data-doc-pager aria-label="Previous and next section">
        <a class="doc-pager-link prev" data-doc-prev hidden><span class="doc-pager-label">Previous section</span><strong></strong></a>
        <a class="doc-pager-link next" data-doc-next hidden><span class="doc-pager-label">Next section</span><strong></strong></a>
      </nav>
      <aside class="doc-feedback" aria-label="Feedback">
        <p><strong>Something wrong or missing?</strong> Tell us in the <a href="${safeUrl(cfg.supportUrl || SUPPORT_SERVER_INVITE)}" rel="noopener noreferrer">support server</a> and say which section, or fix it yourself: <a class="doc-edit" href="${DOCS_EDIT_URL}" rel="noopener noreferrer">Edit this page</a> on GitHub opens a pull request.</p>
      </aside>
    </article>`);

  const words = article.replace(/<[^>]+>/g, " ").split(/\s+/).filter(Boolean).length;
  const minutes = Math.max(1, Math.round(words / 230));
  const guides = DOC_GROUPS.find(g => g.title === "Guides")?.sections.length ?? 0;
  const start: { href: string; title: string; text: string; icon: IconId }[] = [
    { href: "#quickstart", title: "Set up Thalor", text: "Invite, role order, a log channel and a preset, in about ten minutes.", icon: "check" },
    { href: "#permissions", title: "Permissions", text: "Who can run what, and exactly what Thalor asks for.", icon: "lock" },
    { href: "#hidden-channels", title: "Hidden channels", text: "Why a channel shows as ___hidden___ and how to fix it.", icon: "eye" },
    { href: "/troubleshooting", title: "Troubleshooting", text: "Step-by-step fixes for the usual problems.", icon: "alert" },
  ];

  const body = `${iconSprite(start.map(x => x.icon))}
<div class="wrap">
  ${breadcrumb("Docs")}
  <header class="cl-head ph-head">
    <div class="cl-head-text">
      <h1>Guides</h1>
      <p class="lead">Start with setup, then pick a guide for the feature you want. Commands are shown exactly as you type them in Discord. Stuck? Try <a href="/troubleshooting">Fix a problem</a> or the <a href="/commands">full command list</a>.</p>
    </div>
  </header>
  ${statStrip([
    { label: "Guides", value: fmtNum(guides), note: `${fmtNum(docAnchors().length)} sections in all` },
    { label: "Reading time", value: `${minutes} min`, note: "for the whole page" },
    { label: "Written for", value: `v${escapeHtml(cfg.version)}`, note: `<a href="/changelog">what changed</a>` },
  ], "Documentation in numbers")}

  <ul class="doc-start" aria-label="Start here">
    ${start.map(x => `<li><a href="${x.href}">${icon(x.icon)}<strong>${escapeHtml(x.title)}</strong><span>${escapeHtml(x.text)}</span></a></li>`).join("\n    ")}
  </ul>

  <details class="toc-mobile toc-sticky" data-toc-sticky>
    <summary>On this page</summary>
    <nav aria-label="On this page (mobile)">
      ${toc}
    </nav>
  </details>

  <div class="split docs-split">
    <aside class="toc docs-toc" aria-label="On this page">
      <div class="toc-filter" data-js-only>
        <label class="visually-hidden" for="toc-filter">Filter sections</label>
        <input id="toc-filter" type="search" placeholder="Filter sections" autocomplete="off" spellcheck="false" maxlength="60" aria-controls="docs-toc-list">
      </div>
      <div id="docs-toc-list">
      ${toc}
      </div>
      <p class="toc-empty" id="toc-empty" hidden>No section matches.</p>
      ${sideHelp(cfg)}
      <p class="side-title">Elsewhere</p>
      <ul>
        <li><a href="/commands">Commands</a></li>
        <li><a href="/troubleshooting">Troubleshooting</a></li>
        <li><a href="/changelog">Changelog</a></li>
        <li><a href="/changelog.xml">Changelog feed (Atom/RSS)</a></li>
        <li><a href="${safeUrl(cfg.supportUrl || SUPPORT_SERVER_INVITE)}" rel="noopener noreferrer">Support server</a></li>
        <li><a href="${FRAMEWORK_URL}" rel="noopener noreferrer">djs-plugin framework</a></li>
        <li><a href="${FRAMEWORK_SITE_URL}" rel="noopener noreferrer">Framework website</a></li>
      </ul>
      <a class="cl-top" href="#main">Back to top &uarr;</a>
    </aside>
${article}
  </div>
</div>`;

  return page(cfg, {
    title: "Docs | Thalor",
    description:
      "Set up the Thalor Discord bot and use every feature: moderation, automod, appeals, logging, tickets, verification, the dashboard and permissions.",
    path: "/docs",
    body,
    faqs,
  });
}
