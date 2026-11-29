# AegisDeno Support Server Guide

The official place to get help with Aegis, follow releases and suggest features
is the **AegisDeno Support Server** on Discord:

- Join: https://discord.gg/DkZUgm3q4F (permanent invite, opens on `verify`)
- Website: https://aegis-d7af.fadehost.app
- Add Aegis to your server: https://aegis-d7af.fadehost.app/invite
- Dashboard: https://aegis-d7af.fadehost.app/dashboard

This guide describes the server as it actually is. The channel list, topics,
roles and permissions below were read from the live server through the Discord
API on 2026-11-29 (bot version 3.15.2). Where a channel has no topic, the
description says so and explains the channel from its name, its pinned posts
and its permissions. When the server changes, update this file in the same
pull request as any code that depends on it.

Contents

1. [Joining and verifying](#1-joining-and-verifying)
2. [Server rules](#2-server-rules)
3. [Channel reference](#3-channel-reference)
4. [Getting help](#4-getting-help)
5. [Reporting bugs and security issues](#5-reporting-bugs-and-security-issues)
6. [Suggestions and polls](#6-suggestions-and-polls)
7. [Roles](#7-roles)
8. [Links](#8-links)
9. [Staff notes: how Aegis is wired here](#9-staff-notes-how-aegis-is-wired-here)
10. [Staff notes: known gaps on the server](#10-staff-notes-known-gaps-on-the-server)
11. [Checklist after changing the server](#11-checklist-after-changing-the-server)

---

## 1. Joining and verifying

The invite drops you in `verify`. Until you verify, that is the only channel
you can see; every other channel is hidden from `@everyone`.

1. Open `verify` and press the **Verify** button on the Aegis panel
   ("Server Verification"). It is a one-click check that keeps raid bots out.
2. Aegis gives you the `👤 Member` role. `verify` disappears from your channel
   list and the rest of the server appears.
3. Read `📜・rules`, then `🚀-getting-started` if you are setting Aegis up in
   your own server.

Server settings that affect new members:

| Setting | Value on the server |
|---|---|
| Community server | On (rules channel is `📜・rules`) |
| Verification level | Low: a verified email on your Discord account |
| Explicit media filter | Scans media from all members |
| Default notifications | Mentions only |
| 2FA for moderation | Required for staff with moderation permissions |
| Membership screening (Discord onboarding) | Off; the Aegis Verify button is the gate |

---

## 2. Server rules

These are the rules posted in `📜・rules`, unchanged in meaning:

1. **Follow Discord's Terms of Service and Community Guidelines.**
   https://dis.gd/tos and https://dis.gd/guidelines
2. **Be respectful.** No harassment, hate speech, slurs or toxic behaviour.
   Disagreements happen; keep them civil.
3. **No unsolicited advertising or DMs.** Do not post invite links, spam
   promotions or DM members to advertise without staff permission.
4. **Keep content safe for work.** No NSFW, gore, or suspicious or phishing
   links anywhere on the server.
5. **No spam or mass mentions.** Do not flood messages, spam emotes, or ping
   `@everyone`, `@here` or staff roles without a reason.
6. **Use the right channels.** Bot commands in `🤖-bot-commands`, support
   questions in `❓-setup-help` or `🎟️-open-a-ticket`, feature ideas in
   `💡-suggestions`.
7. **Follow staff instructions.** If you disagree with a moderation action,
   open a ticket instead of arguing in public chat.
8. **Voice etiquette.** No soundboard spam, screamers or loud background noise.
   (The server has no voice channels at the moment; the rule applies if any
   are added.)

Infractions are logged by Aegis. Repeated warnings escalate to timeouts, kicks
or bans; staff can see the exact ladder with `/escalation status`.

---

## 3. Channel reference

The server has three categories and two channels outside any category. There
are no voice channels and no forum channels.

```
(no category)
  moderator-only            staff only, Discord's community updates channel
  verify                    entry gate, the invite lands here

📌 𝗜𝗡𝗙𝗢𝗥𝗠𝗔𝗧𝗜𝗢𝗡
  📜・rules                  read-only, server rules
  📢・announcements          announcement channel, read-only
  🚀-getting-started        read-only, setup guide for your own server
  🔗-links                  read-only, official links
  🗳️-topgg-votes            read-only, Top.gg vote feed

💬 COMMUNITY
  💬-general                open chat
  🤖-bot-commands           try Aegis commands here
  💡-suggestions            /suggest submit only, vote with buttons
  📊-polls                  staff post polls, members vote

🛠️ SUPPORT CENTER
  🎟️-open-a-ticket          ticket panel for private help
  ❓-setup-help             public setup questions
```

Who can see and post, as set on the server:

| Channel | Full name on Discord | Unverified | `👤 Member` | Who posts |
|---|---|---|---|---|
| `#verify` | `verify` | View | Hidden | Aegis (panel) |
| `#rules` | `📜・rules` | Hidden | View, react | Staff |
| `#announcements` | `📢・announcements` | Hidden | View, react | Staff |
| `#getting-started` | `🚀-getting-started` | Hidden | View, react | Staff |
| `#links` | `🔗-links` | Hidden | View, react | Staff |
| `#topgg-votes` | `🗳️-topgg-votes` | Hidden | View, react | Vote feed |
| `#general` | `💬-general` | Hidden | Send, react, commands | Members |
| `#bot-commands` | `🤖-bot-commands` | Hidden | Send, react, commands | Members |
| `#suggestions` | `💡-suggestions` | Hidden | View, commands | Aegis (via `/suggest submit`) |
| `#polls` | `📊-polls` | Hidden | View, vote | Moderators |
| `#open-a-ticket` | `🎟️-open-a-ticket` | Hidden | View, press button | Aegis (panel) |
| `#setup-help` | `❓-setup-help` | Hidden | View only (see section 10) | Support Team |
| `#moderator-only` | `moderator-only` | Hidden | Hidden | Staff, Discord |

Each channel below has its real topic (or "none"), what it is for, and a
paste-ready topic. The paste-ready topics are plain text and stay under
Discord's 1024-character limit; where the current topic is already right, the
suggested one only drops the stray backticks around it.

### Outside a category

#### `verify`

- **Current topic:** none.
- **What it is for:** the landing channel for the permanent invite and the
  server's system channel, so Discord's own join messages appear here too. It
  holds the Aegis verification panels ("Server Verification" and
  "Verification"). Pressing the button gives `👤 Member`, which hides this
  channel and unlocks the rest.
- **Posting:** nobody but staff and Aegis; unverified members can only read.

`#verify`
```text
Press Verify below to unlock the server. It is a one-click check that keeps raid bots out. Once verified this channel disappears and the rest of the server opens. Stuck? Rejoin with https://discord.gg/DkZUgm3q4F and try again.
```

#### `moderator-only`

- **Current topic:** none.
- **What it is for:** Discord's community updates channel (set as the public
  updates channel in Server Settings), where Discord posts notices for
  community servers. Staff also use it to try Aegis commands privately, for
  example `/ping` and `/about` diagnostics.
- **Posting:** hidden from `@everyone`; staff only.

`#moderator-only`
```text
Staff only. Discord sends community server notices here. Use it for private command tests (/ping, /about, /diagnostics) instead of public channels.
```

### 📌 𝗜𝗡𝗙𝗢𝗥𝗠𝗔𝗧𝗜𝗢𝗡

All five channels are read-only for members (they can react) and hidden from
anyone who has not verified. `⚔️ Moderator` and `🛠️ Support Team` can post.

#### `📜・rules`

- **Current topic:** "Read before chatting. Follow Discord ToS and treat
  everyone with respect."
- **What it is for:** the eight server rules in section 2. It is the rules
  channel Discord shows in the member list and server guide.

`#rules`
```text
Read before chatting. Follow Discord ToS and treat everyone with respect.
```

#### `📢・announcements`

- **Current topic:** "Official bot updates, changelogs, and downtime notices."
- **What it is for:** an announcement channel, so other servers can follow it.
  Staff post new releases with a summary and links to the status page and
  changelog, plus maintenance or downtime notices. The pinned Aegis embed says
  to turn on channel notifications to hear about releases.

`#announcements`
```text
Official bot updates, changelogs, and downtime notices. Full release history: https://aegis-d7af.fadehost.app/changelog - Live status: https://aegis-d7af.fadehost.app/status
```

#### `🚀-getting-started`

- **Current topic:** "New to AegisDeno? Follow this quick setup guide."
- **What it is for:** a step-by-step guide for adding Aegis to your own
  server: invite it, apply a preset, set up logging, tickets, verification,
  welcome messages and automod, then check everything with `/diagnostics`.
  Some commands in the posted guide are out of date; section 10 lists the
  corrections.

`#getting-started`
```text
New to Aegis? Add it from https://aegis-d7af.fadehost.app/invite, then follow this guide. Every command is listed at https://aegis-d7af.fadehost.app/commands and /help works in any server.
```

#### `🔗-links`

- **Current topic:** "Official AegisDeno website, documentation, GitHub, and
  invite links."
- **What it is for:** the trusted list of official links, so members can tell
  a real Aegis link from a fake one. The current post still points at the
  retired Fly.io address; section 10 has the replacement list.

`#links`
```text
Official Aegis links. Website: https://aegis-d7af.fadehost.app/ - Invite: https://aegis-d7af.fadehost.app/invite - Dashboard: https://aegis-d7af.fadehost.app/dashboard - Docs: https://aegis-d7af.fadehost.app/docs - Status: https://aegis-d7af.fadehost.app/status - Source: https://github.com/watispro1/aegis-discord-bot - Support server: https://discord.gg/DkZUgm3q4F
```

#### `🗳️-topgg-votes`

- **Current topic:** "Live feed of Top.gg upvotes. Thanks for supporting the
  bot!"
- **What it is for:** meant for a feed of Top.gg votes. It is empty, and the
  server has no webhook set up to post into it. Aegis itself only reports its
  server count to Top.gg (when `TOPGG_TOKEN` is set); it does not post votes.

`#topgg-votes`
```text
Thank-you feed for Top.gg votes. Voting is free and helps more servers find Aegis.
```

### 💬 COMMUNITY

Hidden until you verify. Members can talk in `💬-general` and
`🤖-bot-commands`; the other two are driven by buttons.

#### `💬-general`

- **Current topic:** "General discussion. Chat about Discord bots, server
  setups, and tech."
- **What it is for:** the main chat. The pinned welcome post lists what fits
  here: server setup ideas and moderation tips, Discord bot development with
  TypeScript and discord.js, and tech, gaming and general chat. Bot help goes
  to the support channels and command tests to `🤖-bot-commands`.
- **Posting:** members can send messages and react. Attaching files and link
  embeds are not granted to `👤 Member` here.

`#general`
```text
General discussion. Chat about Discord bots, server setups, and tech. Bot help goes in #setup-help or #open-a-ticket, command tests in #bot-commands.
```

#### `🤖-bot-commands`

- **Current topic:** "Public playground for testing AegisDeno slash commands."
- **What it is for:** trying Aegis without cluttering chat: `/help`, `/ping`,
  `/serverinfo`, `/userinfo`, `/poll`, `/remindme set` and the economy commands.
  Polls members start here post their results here when they close.

`#bot-commands`
```text
Public playground for testing Aegis slash commands. Start with /help, or browse https://aegis-d7af.fadehost.app/commands
```

#### `💡-suggestions`

- **Current topic:** "Share feature requests and vote on ideas with buttons."
- **What it is for:** feature requests for Aegis. Members cannot type here:
  run `/suggest submit`, fill in the form, and Aegis posts the idea with
  voting buttons. Staff mark each one as under consideration, approved or
  rejected with a reason, and the author gets a DM.

`#suggestions`
```text
Share feature requests and vote on ideas with buttons. Run /suggest submit to post one idea at a time; staff reply with a decision and a reason.
```

#### `📊-polls`

- **Current topic:** "Community polls and feedback voting."
- **What it is for:** polls from staff about feature priorities and server
  decisions. Only `⚔️ Moderator` can post; members vote on the poll cards.

`#polls`
```text
Community polls and feedback voting. Staff post the polls; vote on the poll cards.
```

### 🛠️ SUPPORT CENTER

Hidden until you verify. `🛠️ Support Team` can post in both channels.

#### `🎟️-open-a-ticket`

- **Current topic:** "Interactive support panel created via /ticket setup for
  opening private support tickets."
- **What it is for:** private help. Press the button on the "Tickets" panel and
  Aegis opens a channel that only you and the support staff can see. Use it for
  anything you should not post publicly: your server's setup, logs, account
  problems, or an appeal of a moderation action on this server.

`#open-a-ticket`
```text
Need private help? Press the button to open a ticket only you and staff can see. Use it for logs, your server's setup and anything you should not share in public. Never send a bot token or a password.
```

#### `❓-setup-help`

- **Current topic:** none.
- **What it is for:** public setup and troubleshooting questions, one thread
  per problem. The pinned Aegis post asks you to include what you were trying
  to do, the exact command you ran, any error message, and your server ID (from
  `/serverinfo`). At the moment members can read this channel but cannot post
  or start threads; see section 10.

`#setup-help`
```text
Setup and troubleshooting questions, one thread per problem. Include what you were trying to do, the exact command, any error, and your server ID from /serverinfo. Private details go in #open-a-ticket.
```

---

## 4. Getting help

1. **Check the docs first.** https://aegis-d7af.fadehost.app/docs covers setup
   and every module, and https://aegis-d7af.fadehost.app/commands lists every
   command with its options. In your own server, `/help` explains a command and
   `/diagnostics` shows which permissions Aegis is missing.
2. **Is it down?** Check https://aegis-d7af.fadehost.app/status before
   reporting an outage. Outages and maintenance are announced in
   `📢・announcements`.
3. **Public question:** ask in `❓-setup-help` with what you tried, the exact
   command, the error and your server ID.
4. **Private question:** open a ticket in `🎟️-open-a-ticket`. A member of
   `🛠️ Support Team` will answer there.
5. **Never share secrets.** Staff will never ask for a bot token, a database
   password or your Discord password.

---

## 5. Reporting bugs and security issues

The server has no dedicated bug channel. Report bugs in one of these places:

- **GitHub issues** (preferred for anything reproducible):
  https://github.com/watispro1/aegis-discord-bot/issues. The bug template asks
  for the steps, what you expected, what happened and the version.
- **A ticket** in `🎟️-open-a-ticket` if the report includes private details
  from your server.

A good report has the version shown by `/about`, the exact command or page,
what you expected, what happened, and any error text with IDs and secrets
removed.

**Security issues are not bugs to post in public.** Follow
https://aegis-d7af.fadehost.app/security to report a vulnerability privately.

---

## 6. Suggestions and polls

- Post an idea with `/suggest submit` in `💡-suggestions` (one idea per
  suggestion). Members vote with the buttons.
- Staff review suggestions with `/suggest consider`, `/suggest approve` and
  `/suggest deny`, each with a reason, and the author gets a DM.
- `/suggest info` shows the votes and status of one suggestion.
- Polls about priorities are posted by moderators in `📊-polls`. Anyone can
  try `/poll` in `🤖-bot-commands`.

---

## 7. Roles

From highest to lowest, as ordered on the server:

| Role | Who has it | What it can do here |
|---|---|---|
| `🛡️ Aegis Founder` | The owner | Administrator |
| `⚔️ Administrator` | Server admins | Administrator |
| `⚔️ Moderator` | Moderators | Kick, ban, manage messages; posts in the information channels and `📊-polls` |
| `🛠️ Support Team` | Support helpers | Manage messages; answers tickets and `❓-setup-help`, posts in the information channels |
| `🚀 Server Booster` | Discord manages it for boosters | Cosmetic, shown separately in the member list |
| `💻 Verified Developer` | Members recognised as developers | Cosmetic, shown separately in the member list |
| `AegisDeno` | The Aegis bot (managed by Discord) | Administrator; runs verification, tickets, suggestions and polls |
| `Sapphire` | The Sapphire bot (managed by Discord) | Administrator |
| `👤 Member` | Everyone who pressed Verify | Unlocks the community and support channels |
| `🚫 Muted / Timed Out` | Members under a mute | Restricted role for members in a cooldown |
| `@everyone` | Everyone, before verifying | Sees `verify` only |

Aegis can only manage roles below its own role, so `AegisDeno` must stay above
`👤 Member` and `🚫 Muted / Timed Out` or verification stops working.

---

## 8. Links

| What | Link |
|---|---|
| Website | https://aegis-d7af.fadehost.app |
| Add Aegis to a server | https://aegis-d7af.fadehost.app/invite |
| Dashboard | https://aegis-d7af.fadehost.app/dashboard |
| Docs | https://aegis-d7af.fadehost.app/docs |
| Command list | https://aegis-d7af.fadehost.app/commands |
| Status | https://aegis-d7af.fadehost.app/status |
| Changelog | https://aegis-d7af.fadehost.app/changelog |
| Dashboard changelog | https://aegis-d7af.fadehost.app/dashboard/changelog |
| Security reports | https://aegis-d7af.fadehost.app/security |
| Terms and privacy | https://aegis-d7af.fadehost.app/terms and https://aegis-d7af.fadehost.app/privacy |
| Source (proprietary, all rights reserved) | https://github.com/watispro1/aegis-discord-bot |
| Support server | https://discord.gg/DkZUgm3q4F |

The old `aegisdeno.fly.dev` address and the old `watispro1/aegisdeno` GitHub
path are retired. Treat any other site claiming to be Aegis as fake.

---

## 9. Staff notes: how Aegis is wired here

These commands create the panels that are on the server today. Run them from
`moderator-only` so nothing lands in public chat. Each line is checked against
the live command definitions by `tests/serverDocs.test.ts`.

Verification gate in `verify`:

```bash
/verify setup channel:#verify verified_role:@👤 Member type:One-Click Button
/verify info
```

Ticket panel in `🎟️-open-a-ticket`, answered by `🛠️ Support Team`:

```bash
/ticket setup channel:#open-a-ticket staff_role:@🛠️ Support Team
/ticket settings autoclose_hours:48 transcripts:true
/ticket claim
/ticket close reason:Resolved
```

Suggestions in `💡-suggestions`:

```bash
/suggest setup channel:#suggestions
/suggest consider id:5d0c8a1e-7b3f-4c2e-9a61-2f4b8e9d1c70 reason:Looking into it
/suggest approve id:5d0c8a1e-7b3f-4c2e-9a61-2f4b8e9d1c70 reason:Planned for the next release
/suggest deny id:5d0c8a1e-7b3f-4c2e-9a61-2f4b8e9d1c70 reason:Out of scope
```

Release posts in `📢・announcements`:

```bash
/announce channel:#announcements message:Aegis 3.15.2 is out, see the changelog on the website title:Aegis 3.15.2
```

Checks after any change to the server or the bot:

```bash
/diagnostics
/config view
/logging status
/automod status
/escalation status
/welcome status
/rolepanel list
/about
```

There is no audit log channel on the server yet. If one is added, point Aegis
at it:

```bash
/logging channel channel:#mod-logs
/logging test
```

---

## 10. Staff notes: known gaps on the server

Found while reading the server on 2026-11-29. Nothing was changed on Discord;
these are for a server admin to fix by hand.

1. **`❓-setup-help` does not accept posts.** The category denies Send
   Messages, Create Public Threads and Send Messages in Threads for
   `@everyone`, and `👤 Member` is only allowed View Channel and Read Message
   History. The pinned post asks members to create a thread, which they
   cannot do. Allow Send Messages in Threads and Create Public Threads (and
   Send Messages if questions should go straight into the channel) for
   `👤 Member` on this channel.
2. **`🔗-links` points at retired addresses.** It lists
   `https://aegisdeno.fly.dev` for the website, docs and commands and
   `https://github.com/watispro1/aegisdeno` for the source. Replace it with the
   table in section 8.
3. **`🚀-getting-started` has commands that no longer exist in that form.**
   - There is no `preset:` option on `/preset apply`; the presets are
     `type:Casual Server`, `type:Standard Community`, `type:Gaming Hub` and
     `type:Strict Security` (there is no "minimal" preset).
   - There is no `type:button` choice on `/verify setup`; it is
     `type:One-Click Button` or `type:CAPTCHA Verification`.
   - There is no `action:warn` choice on `/automod words action`; the choices
     are `Delete message`, `Delete and warn` and `Delete and timeout`.
   - The docs link still points at `aegisdeno.fly.dev`; use
     https://aegis-d7af.fadehost.app/docs.
   - The bot invite in step 1 has no permissions attached; use
     https://aegis-d7af.fadehost.app/invite, which asks for the permissions
     Aegis needs.
4. **The old support invite expired.** `discord.gg/HwTbCYC4PM` no longer
   works; the site and docs now use the permanent invite
   `https://discord.gg/DkZUgm3q4F`.
5. **No staff log channel.** The server has no channel for moderation logs
   or ticket transcripts, so moderation actions and closed tickets are not
   kept anywhere staff can scroll back through. Adding a staff-only `mod-logs` channel and running
   the logging commands in section 9 fixes that.
6. **`🗳️-topgg-votes` is empty.** Nothing posts into it. Either connect a
   Top.gg vote webhook or remove the channel.
7. **A second, unused server.** The bot is also in a server named "Aegis
   Support & Community" that has only a `general` text channel, a `General`
   voice channel and four staff roles. It is not linked from anywhere. Either
   finish it or leave it out of the docs, as this guide does.

---

## 11. Checklist after changing the server

- [ ] The invite https://discord.gg/DkZUgm3q4F still opens on `verify`.
- [ ] Pressing Verify on a test account gives `👤 Member` and hides `verify`.
- [ ] A test account can post in `💬-general` and `🤖-bot-commands`, and
      cannot post in the information channels.
- [ ] `/suggest submit` posts in `💡-suggestions` with voting buttons.
- [ ] The ticket button in `🎟️-open-a-ticket` opens a private channel that
      `🛠️ Support Team` can see.
- [ ] Every link in `🔗-links` opens the right page.
- [ ] Channel topics match section 3, and this file is updated in the same
      pull request.

Document version: 3.15.2, checked against the live server on 2026-11-29.
