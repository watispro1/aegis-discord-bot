/**
 * Content for the public /features page, by category. Command references are
 * command paths ("warn", "trust user"); the page looks each one up in the real
 * command catalog to print its name and link it, and a test fails if any of
 * them stops existing. Icons are symbols in FEATURE_ICONS (an in-page sprite).
 */

export interface FeatureCard {
  id: string;
  icon: IconId;
  title: string;
  text: string;
  /** Command paths, e.g. "case view". */
  commands: string[];
  /** Dashboard page this lives on, shown as a badge. */
  dashboard?: string;
}

export interface FeatureCategory {
  id: string;
  title: string;
  lead: string;
  cards: FeatureCard[];
}

export type IconId =
  | "shield" | "gavel" | "filter" | "alert" | "gauge" | "people" | "ticket" | "layout" | "pulse"
  | "clock" | "eye" | "chart" | "lock" | "star" | "bell" | "role" | "check" | "mail";

/** 24×24 stroke icons, drawn with currentColor so they follow the theme. */
export const FEATURE_ICONS: Record<IconId, string> = {
  shield: '<path d="M12 3 19 6v6c0 4.4-3 7.6-7 9-4-1.4-7-4.6-7-9V6l7-3Z"/>',
  gavel: '<path d="m14 4 6 6M11 7l6 6M8 10l5-5 6 6-5 5zM3 21l7-7"/>',
  filter: '<path d="M4 5h16l-6 8v6l-4-2v-4z"/>',
  alert: '<path d="M12 3 2 20h20L12 3Zm0 6v5m0 3v.5"/>',
  gauge: '<path d="M4 16a8 8 0 1 1 16 0M12 16l4-5"/><circle cx="12" cy="16" r="1"/>',
  people: '<circle cx="9" cy="8" r="3"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6M16 5a3 3 0 0 1 0 6M18 14c2 .7 3 2.6 3 6"/>',
  ticket: '<path d="M4 7h16v3a2 2 0 0 0 0 4v3H4v-3a2 2 0 0 0 0-4z"/>',
  layout: '<rect x="3" y="4" width="18" height="16" rx="1"/><path d="M9 4v16M9 10h12"/>',
  pulse: '<path d="M3 12h4l2-5 4 10 2-5h6"/>',
  clock: '<circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/>',
  eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
  chart: '<path d="M4 20V4M4 20h16M8 16v-5M12 16V8M16 16v-3"/>',
  lock: '<rect x="5" y="11" width="14" height="9" rx="1"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  star: '<path d="m12 3 2.7 5.6 6.3.9-4.5 4.4 1 6.1L12 17l-5.5 3 1-6.1L3 9.5l6.3-.9z"/>',
  bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 20a2 2 0 0 0 4 0"/>',
  role: '<path d="M4 7h10l6 5-6 5H4z"/><circle cx="8" cy="12" r="1"/>',
  check: '<path d="M4 12l5 5L20 6"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="1"/><path d="m3 7 9 6 9-6"/>',
};

/** Headline features for the hero strip. */
/** `outcome` is the one-line result shown on the home page. */
export const HEADLINE: Array<{ icon: IconId; title: string; outcome: string; text: string; href: string }> = [
  { icon: "alert", title: "Incident Mode", outcome: "Restore a lockdown with one command.", text: "One switch for raids: slowmode, lockdown, a join gate and paused invites, all undone exactly when it ends.", href: "#incident" },
  { icon: "gauge", title: "Trust Score", outcome: "Know exactly why a member was flagged.", text: "An explainable 0–100 score per member, with every factor shown. Opt-in integrations for automod and the join gate.", href: "#trust" },
  { icon: "layout", title: "Web dashboard", outcome: "Review cases and change settings from your browser.", text: "Cases, members, settings, analytics and Incident Mode in your browser, with the same permission checks as the commands.", href: "#dashboard" },
];

export const FEATURE_CATEGORIES: FeatureCategory[] = [
  {
    id: "moderation", title: "Moderation", lead: "Careful versions of the basics. Every action checks role hierarchy, asks before anything drastic and becomes a numbered case.",
    cards: [
      { id: "actions", icon: "gavel", title: "Warn, timeout, kick and ban", text: "Reason suggestions, proof attachments and an Undo button on reversible actions. Mass ban for raids, softban to clear a member's recent messages without keeping them out, and nickname changes.", commands: ["warn", "timeout", "kick", "ban", "massban", "softban", "unban", "removetimeout", "nickname"], dashboard: "Members" },
      { id: "cases", icon: "chart", title: "Cases and history", text: "Numbered cases with moderator, reason and proof. Look one up, search by member, moderator, action, reason or date, edit or delete it, export a CSV, or page through a member's record.", commands: ["case view", "case search", "case user", "case edit", "case export", "modhistory", "infractions"], dashboard: "Cases" },
      { id: "warnings", icon: "bell", title: "Warnings and escalation", text: "Warnings can expire after a set time, and escalation rules turn repeat warnings into timeouts, kicks or bans, never repeating a step or going back down.", commands: ["warnings", "clearwarnings", "escalation add", "escalation expiry", "escalation status"], dashboard: "Escalation" },
      { id: "channels", icon: "lock", title: "Locks, slowmode and purge", text: "Lock a channel, a category or every text channel and restore exactly what was there, set slowmode, and bulk-delete messages with filters.", commands: ["lock channel", "lock category", "lock server", "lock unlock", "slowmode set", "purge"] },
      { id: "temproles", icon: "role", title: "Temporary roles", text: "Give a role for anything from a minute to a year. Thalor takes it off when time runs out, even after a restart, and logs it.", commands: ["temprole add", "temprole remove", "temprole list"] },
      { id: "voice", icon: "people", title: "Voice moderation", text: "Disconnect, move, server-mute or server-deafen a member, or move everyone from one voice channel to another (bots stay unless you say so). Undo on mute, deafen and move, and every action goes to the mod log.", commands: ["voice disconnect", "voice move", "voice mute", "voice deafen", "voice moveall"] },
      { id: "notes", icon: "eye", title: "Staff notes and Ghost Watch", text: "Private staff notes on members, and a watchlist that alerts staff when a watched member joins or changes roles.", commands: ["note add", "note view", "watchlist add", "watchlist list"], dashboard: "Ghost Watch" },
      { id: "reports", icon: "chart", title: "Reports and the staff digest", text: "Moderation reports, per-moderator stats, an activity summary, and an opt-in weekly digest posted on the day and hour you pick in your time zone.", commands: ["modreport", "modstats", "activitysummary", "digest setup", "digest preview"], dashboard: "Staff digest" },
    ],
  },
  {
    id: "automod", title: "Automod & Safety", lead: "Filters that act before a human has to, with exemptions for the roles and channels you trust.",
    cards: [
      { id: "filters", icon: "filter", title: "Content filters", text: "Blocked words, links (with an allowed-domains list), invites to other servers, mention spam, message spam, repeated messages, caps floods, emoji walls and zalgo text. Each rule has its own action and an adjustable timeout.", commands: ["automod words add", "automod links allow", "automod invites toggle", "automod duplicates limit", "automod emoji limit", "automod timeout", "automod status"], dashboard: "Automod" },
      { id: "exempt", icon: "check", title: "Exemptions and presets", text: "Exempt staff roles and channels, or start from a ready-made preset and adjust it.", commands: ["automod exempt addrole", "preset apply", "preset view"], dashboard: "Automod" },
      { id: "verification", icon: "shield", title: "Verification", text: "A button or captcha panel that gives a verified role, verifying members by hand or 50 at a time, and an optional kick for members who never verify.", commands: ["verify setup", "verify user", "verify batch", "verify autokick", "verify info"], dashboard: "Verification" },
      { id: "antinuke", icon: "shield", title: "Anti-nuke", text: "Opt-in and off by default: when one account deletes channels or roles, bans or kicks too many times in a few seconds, Thalor removes that account's dangerous roles (or times it out) and alerts the log channel. Set the limits and the response, and whitelist trusted members, bots and roles. The owner is never acted on.", commands: ["antinuke enable", "antinuke limits", "antinuke action", "antinuke whitelist add", "antinuke status"] },
      { id: "dehoist", icon: "people", title: "Name cleanup (dehoist)", text: "Opt-in: members who join or rename with a leading symbol or invisible character to jump to the top of the member list get a clean nickname. Bots, the owner, staff with Manage Nicknames and members above Thalor's role are skipped; preview first or clean one member by hand.", commands: ["dehoist enable", "dehoist preview", "dehoist member", "dehoist status"] },
      { id: "media-safety", icon: "eye", title: "Flagged media", text: "Choose what reposts (the starboard, ModMail and ticket transcripts) do with images Discord flags as unsafe.", commands: ["config media-safety"], dashboard: "Settings" },
    ],
  },
  {
    id: "incident", title: "Incident Mode", lead: "Raid response in one command, recorded and reversible.",
    cards: [
      { id: "incident-switch", icon: "alert", title: "One switch for raids", text: "Slowmode, lockdown of public or picked channels, a join gate for new accounts and paused invites. Ending it restores exactly what it changed, even after a restart.", commands: ["incident start", "incident end", "incident status"], dashboard: "Incident Mode" },
      { id: "incident-auto", icon: "pulse", title: "Auto-trigger and reports", text: "Optionally starts by itself on a burst of joins. Every incident keeps a timeline and a report for 90 days.", commands: ["incident auto"], dashboard: "Incident Mode" },
    ],
  },
  {
    id: "trust", title: "Trust Score", lead: "Who is likely fine and who to watch, with the reasons shown. Counts and dates only, never message content.",
    cards: [
      { id: "trust-score", icon: "gauge", title: "Explainable score", text: "Account age, time in the server, verification, activity, cases and warnings by severity and recency, automod hits and join-gate flags, each shown as plus or minus points.", commands: ["trust user", "userinfo"], dashboard: "Trust Score" },
      { id: "trust-integrations", icon: "role", title: "Opt-in integrations", text: "Link filtering only for low-trust members, a trust threshold for Incident Mode's join gate, and a low-trust role given and taken away as scores change. All off until you turn them on.", commands: ["trust config"], dashboard: "Trust Score" },
    ],
  },
  {
    id: "community", title: "Community", lead: "The friendly side of running a server.",
    cards: [
      { id: "welcome", icon: "people", title: "Welcome and goodbye", text: "Messages with embeds and placeholders like the member's place ({memberOrdinal}) and how long they stayed ({timeInServer}), a private preview, a real test post, and a join role that waits for membership screening.", commands: ["welcome channel", "welcome message", "welcome preview", "welcome test", "welcome role"], dashboard: "Welcome & Goodbye" },
      { id: "roles", icon: "role", title: "Role panels", text: "Self-assign roles with buttons or menus. Only roles below yours and Thalor's, and never roles with staff permissions.", commands: ["rolepanel create", "rolepanel list"], dashboard: "Role panels" },
      { id: "engage", icon: "star", title: "Polls, giveaways, starboard and suggestions", text: "Polls, giveaways with bonus entries for a role, rerolls and cancelling, a starboard with a top list that leaves out images Discord flags as unsafe, and a suggestion queue staff approve, deny or consider.", commands: ["poll", "giveaway start", "giveaway reroll", "starboard setup", "starboard top", "suggest submit", "suggest approve"], dashboard: "Giveaways" },
      { id: "automation", icon: "clock", title: "Announcements, scheduled messages and autoresponders", text: "Post announcements and custom embeds with a live-preview builder, schedule one-off or repeating channel messages, and reply to keywords automatically.", commands: ["announce", "embed builder", "automation message", "automation repeat", "autoresponder add"], dashboard: "Scheduled messages" },
      { id: "channel-tools", icon: "bell", title: "Sticky messages and auto channels", text: "Keep rules or a how-to at the bottom of a channel with a sticky message (3 per server, 10 with Premium), open a thread on every new post in a channel, or publish every message in an announcement channel to following servers. All off until staff set them up.", commands: ["sticky set", "sticky list", "autochannel thread add", "autochannel publish add", "autochannel list"] },
    ],
  },
  {
    id: "economy", title: "Economy (Beta)", lead: "Open beta, free for every server and on by default. Staff can switch it off with /economy toggle.",
    cards: [
      { id: "economy-coins", icon: "star", title: "Coins, bank and rewards (Beta)", text: "Per-server coins with /daily streaks, /weekly and /work, bank deposits with interest, /pay with limits, a wallet card with your rank and cooldowns, and a coin bonus for voting for Thalor on top.gg (/vote), with vote streaks and optional reminders.", commands: ["daily", "weekly", "work", "balance", "deposit", "withdraw", "interest", "pay", "vote"], dashboard: "Economy" },
      { id: "economy-play", icon: "gauge", title: "Quests, risk and games (Beta)", text: "Daily quests tracked from server activity, riskier /crime and /rob, and optional coinflip, dice and slots with daily loss limits, only if the server allows gambling.", commands: ["quests", "crime", "rob", "gamble coinflip", "gamble dice", "gamble slots"], dashboard: "Economy" },
      { id: "economy-shop", icon: "ticket", title: "Shop, inventory and trades (Beta)", text: "A staff-run shop, an inventory to use or sell items from, all-or-nothing trades both sides confirm, profiles, a leaderboard and a transaction history.", commands: ["shop view", "shop buy", "shop add", "inventory", "use", "trade", "profile", "leaderboard", "transactions"], dashboard: "Economy" },
      { id: "economy-staff", icon: "lock", title: "Staff controls (Beta)", text: "Turn the economy on or off, tune rewards and risk, and give, take or reset a member's coins.", commands: ["economy toggle", "economy config", "economy risk", "economy give", "economy stats"], dashboard: "Economy" },
    ],
  },
  {
    id: "tickets", title: "Tickets, ModMail & Appeals", lead: "Private help channels, a staff inbox in DMs and a fair way back for banned members.",
    cards: [
      { id: "tickets-card", icon: "ticket", title: "Tickets", text: "A ticket panel, claim and rename, add or remove people, and HTML transcripts posted to a log channel when a ticket closes.", commands: ["ticket setup", "ticket claim", "ticket add", "ticket transcript", "ticket settings"], dashboard: "Tickets" },
      { id: "modmail", icon: "mail", title: "ModMail", text: "Members DM Thalor; staff answer from a private thread or forum post, anonymously if they like, with saved snippets, blocks and transcripts kept for 90 days.", commands: ["modmail setup", "modmail reply", "modmail close", "modmail block", "modmail snippet use"], dashboard: "ModMail" },
      { id: "appeals", icon: "check", title: "Ban appeals", text: "Banned members submit an appeal; staff review it with the case attached and approve or deny it.", commands: ["appeal submit", "appeal list", "appeal review"], dashboard: "Appeals" },
    ],
  },
  {
    id: "dashboard", title: "Dashboard", lead: "Everything above in your browser, with the same permission checks as the commands.",
    cards: [
      { id: "dash-pages", icon: "layout", title: "Settings and modules", text: "Every module's settings, module switches, settings export and import, a command palette (Ctrl+K) and a log of every change made through the dashboard.", commands: ["dashboard", "config overview", "config view"], dashboard: "Settings" },
      { id: "dash-members", icon: "people", title: "Members and quick actions", text: "Look up anyone by name or ID, see their cases, warnings, notes and Trust Score, and act with the same hierarchy rules as the commands.", commands: ["userinfo"], dashboard: "Members" },
      { id: "setup", icon: "check", title: "Setup checks", text: "One card that shows what is on, what needs attention and which permissions Thalor is missing, plus the server's preferred language.", commands: ["config overview", "diagnostics", "config language"], dashboard: "Overview" },
    ],
  },
  {
    id: "utility", title: "Info & Utilities", lead: "Quick answers about your server and members, for everyone.",
    cards: [
      { id: "info", icon: "eye", title: "Server, member and role info", text: "Server stats, a member's profile, a role's permissions and whether Thalor can assign it, a channel's overwrites, and full-size avatars and banners.", commands: ["serverinfo", "userinfo", "roleinfo", "channelinfo", "avatar"] },
      { id: "reminders", icon: "clock", title: "Personal reminders", text: "Reminders Thalor DMs you, with edit, snooze and repeat, kept across restarts.", commands: ["remindme set", "remindme edit", "remindme snooze", "remindme list"] },
      { id: "help", icon: "check", title: "Help and Premium status", text: "Help by category with links to the docs, and this server's Premium status with what it adds.", commands: ["help", "premium"] },
    ],
  },
  {
    id: "reliability", title: "Logging & Reliability", lead: "Built to be checked, not trusted blindly.",
    cards: [
      { id: "logging", icon: "eye", title: "Audit logging", text: "Mod actions, joins and leaves, edits with what changed, deletions, bulk deletes with a text transcript, role and nickname changes, channel changes and opt-in voice activity, each category switchable.", commands: ["logging channel", "logging category", "logging toggle", "logging test"], dashboard: "Logging" },
      { id: "status", icon: "pulse", title: "Public status page", text: "Live bot status, uptime history and incident notices at /status, plus latency and version in Discord.", commands: ["ping", "about"] },
      { id: "data", icon: "lock", title: "Your data, your call", text: "Records expire on a fixed schedule, and the server owner can delete everything Thalor stores about the server at once.", commands: ["config delete-data"] },
    ],
  },
];

/** Why Thalor, compared with doing it by hand or with a typical bot. */
export const WHY_ROWS: Array<[string, string, string]> = [
  ["Undo a raid lockdown exactly", "Yes: every change is recorded and restored", "Usually manual"],
  ["See why a member is flagged", "Yes: Trust Score lists every factor", "Rarely"],
  ["Role hierarchy enforced everywhere", "Commands and dashboard use the same rule", "Varies"],
  ["Never pings @everyone by accident", "Mentions are off unless a feature needs one", "Varies"],
  ["Trust Score reads message content", "No: counts and timestamps only", "Often, for similar scores"],
  ["Core features behind a paywall", "No: Premium only raises a few limits", "Common"],
  ["Collects members' online status", "No: the Presence intent is off", "Often"],
];
