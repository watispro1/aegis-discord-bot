# Aegis Support & Community: server blueprint

**Aegis Support & Community** is the official Discord server for Aegis: help
with setup, bug reports, feature ideas and release news.

- Join: https://discord.gg/kyRXD5S89N (permanent invite, never expires)
- Website: https://aegis-d7af.fadehost.app
- Add Aegis to your server: https://aegis-d7af.fadehost.app/invite
- Dashboard: https://aegis-d7af.fadehost.app/dashboard

This file is the full setup plan for that server: every category, channel,
topic, role and permission, and which Aegis command points at which channel.
Section 9 says what exists today and what still has to be created. The current
state was read from the Discord API on 2026-11-29 (server ID
`1572786815339991121`, bot version 3.15.2). Nothing on Discord was changed
while writing it.

An older server, "AegisDeno Support Server", is no longer used and is not linked from anywhere.

Contents

1. [Overview](#1-overview)
2. [Joining and verifying](#2-joining-and-verifying)
3. [Server settings](#3-server-settings)
4. [Roles](#4-roles)
5. [Categories and channels](#5-categories-and-channels)
6. [Where Aegis writes: logs and staff tools](#6-where-aegis-writes-logs-and-staff-tools)
7. [Server rules](#7-server-rules)
8. [Getting help and reporting bugs](#8-getting-help-and-reporting-bugs)
9. [What exists today and what to create](#9-what-exists-today-and-what-to-create)
10. [Setup checklist](#10-setup-checklist)
11. [Links](#11-links)
12. [Checks after changing the server](#12-checks-after-changing-the-server)

---

## 1. Overview

The server is split into six categories:

```
START HERE          verify, rules, announcements, getting-started, links-and-faq, changelog
COMMUNITY           general, bot-commands, suggestions, polls, showcase
SUPPORT CENTER      open-a-ticket, setup-help (forum), bug-reports (forum), feature-requests (forum)
VOICE               General, Support Voice
STAFF               staff-chat, staff-announcements, appeals-review, modmail, bot-status, Staff Voice
LOGS                mod-logs, message-logs, server-logs, member-logs, ticket-transcripts, automod-logs
```

How access works, in one paragraph: someone who joins has only `@everyone`
and can see `#verify` and `#rules`. Pressing Verify makes Aegis give them
`Member`, which opens START HERE, COMMUNITY, SUPPORT CENTER and VOICE. STAFF
and LOGS are hidden from both `@everyone` and `Member` and are opened per staff
role. All of this is done with category and channel permission overwrites, so
the `@everyone` server permissions can stay small.

Channel names are plain lowercase. Emoji prefixes (for example `📜・rules`)
are fine to add later; Aegis stores channel IDs, so renaming a channel never
breaks a setting.

---

## 2. Joining and verifying

1. Open https://discord.gg/kyRXD5S89N. The invite was created on `#general`,
   but a new member cannot see `#general` yet, so Discord shows them what they
   can see: `#verify` and `#rules`.
2. In `#verify`, press the button on the Aegis verification panel. It is a
   one-click check that keeps raid bots and throwaway accounts out.
3. Aegis gives you the `Member` role. `#verify` disappears and the community,
   support and voice channels appear.
4. Read `#rules`, then `#getting-started` if you are adding Aegis to your own
   server.

Members who have not verified within 24 hours are kicked by Aegis (they can
rejoin with the same invite and verify). Staff can verify someone by hand
with `/verify user`.

How it is wired (run these in `#staff-chat`; the full order is in section 10):

```bash
/verify setup channel:#verify verified_role:@Member type:One-Click Button kick_unverified_minutes:1440
/verify info
/verify user target:@member
```

`/verify setup` only posts the panel and remembers the role. It does not
change any channel permissions, so the hiding described above has to be set
by hand as written in section 5. `CAPTCHA Verification` is the other `type`
choice, if raids get past the button.

---

## 3. Server settings

| Setting | Today (2026-11-29) | Set it to |
|---|---|---|
| Verification level | None | **Medium**: account registered on Discord for longer than 5 minutes |
| Explicit image filter | Off | **Filter messages from all members** |
| Default notifications | Only @mentions | Only @mentions (already right) |
| 2FA requirement for moderation | Off | **On** (the owner needs 2FA on their own account first) |
| Community | Off | **On** |
| Rules or guidelines channel | none | `#rules` |
| Community updates channel | none | `#staff-announcements` (Discord's notices to server staff) |
| System messages channel | none | `#general`, with only "boost" messages on; join messages off, because new members cannot see `#general` before verifying |
| Onboarding and membership screening | off | Leave off. The Aegis Verify button is the gate; two gates confuse people |
| Default invite | `kyRXD5S89N` on `#general`, never expires | Keep it. Everything links to this code |
| Widget, discovery | off | Off until the server has settled |

Turning Community on unlocks announcement channels (needed for
`#announcements`) and the community updates channel. Discord asks for a rules
channel and a verified-email or higher verification level during that step;
the values above satisfy both.

---

## 4. Roles

### 4.1 Role list, highest first

The first four staff roles and `AegisDeno` exist today with the colours shown.
The rest are new. Role order on Discord must match this table exactly (see 4.3).

| # | Role | Status | Colour | Hoist (show separately) | Mentionable | Who has it |
|---|---|---|---|---|---|---|
| 1 | `Founder / Owner` | exists | `#E74C3C` | yes | no | The owner |
| 2 | `Lead Developer` | exists | `#9B59B6` | yes | yes | Maintainers of Aegis; server admins |
| 3 | `Head Moderator` | exists | `#E67E22` | yes | yes | Lead of the moderation team |
| 4 | `Moderator` | exists | `#3498DB` | yes | yes | Moderators |
| 5 | `Trial Moderator` | new, optional | `#85C1E9` | yes | yes | New moderators on probation |
| 6 | `Support Team` | new | `#2ECC71` | yes | yes | Helpers who answer tickets, ModMail and the forums |
| 7 | `AegisDeno` | exists (managed by Discord) | none | no | no | The Aegis bot |
| 8 | `Bots` | new | `#607D8B` | yes | no | Any other bot, for grouping only |
| 9 | `Server Booster` | created by Discord on the first boost | `#F47FFF` | yes | no | Boosters (Discord adds and removes it) |
| 10 | `Contributor` | new | `#1ABC9C` | yes | no | People who contributed code, docs or translations |
| 11 | `Member` | new | none | no | no | Everyone who pressed Verify |
| – | `@everyone` | exists | none | – | – | Everyone, including people who have not verified |

Staff also hold `Member`, so they get the normal member permissions from it.
The lists below are what each role itself switches on. Every permission not
listed is off on that role. The names are the ones Discord shows in Server
Settings → Roles → Permissions.

There is no muted role. Aegis mutes with Discord's own timeout (`/timeout`,
automod and the warning ladder all use it), which blocks sending, reacting,
threads and voice in every channel without any overwrites. A role-based mute
would need a deny on every channel and is not needed.

There is also no `Unverified` role. Not having `Member` is what "unverified"
means here, so `@everyone` plays that part.

### 4.2 Server-level permissions per role

#### `Founder / Owner`

- **Allowed:** Administrator.
- The only role with Administrator. The server owner already bypasses every
  permission check; the role exists so the owner shows at the top of the list.

#### `Lead Developer`

- **Allowed:** View Audit Log, View Server Insights, Manage Server, Manage
  Roles, Manage Channels, Manage Webhooks, Manage Expressions, Create
  Expressions, Manage Events, Create Events, Kick Members, Ban Members, Timeout
  Members, Manage Nicknames, Manage Messages, Pin Messages, Manage Threads and
  Posts, Mention @everyone, @here and All Roles, Bypass Slowmode, Mute
  Members, Deafen Members, Move Members, Priority Speaker.
- **Off:** Administrator and everything else.
- Manage Server is what `/logging`, `/verify setup`, `/modmail setup`,
  `/digest` and reviewing suggestions require, so this is the role that
  configures Aegis.

#### `Head Moderator`

- **Allowed:** View Audit Log, Manage Roles, Manage Events, Create Events,
  Kick Members, Ban Members, Timeout Members, Manage Nicknames, Manage
  Messages, Pin Messages, Manage Threads and Posts, Mention @everyone, @here
  and All Roles, Bypass Slowmode, Mute Members, Deafen Members, Move Members,
  Priority Speaker.
- **Off:** Administrator, Manage Server, Manage Channels, Manage Webhooks and
  everything else.
- Manage Roles only reaches roles below `Head Moderator`, so a Head Moderator
  can hand out `Moderator`, `Trial Moderator`, `Support Team`, `Contributor`
  and `Member` but cannot touch `Lead Developer` or above.

#### `Moderator`

- **Allowed:** View Audit Log, Kick Members, Ban Members, Timeout Members,
  Manage Nicknames, Manage Messages, Pin Messages, Manage Threads and Posts,
  Bypass Slowmode, Mute Members, Deafen Members, Move Members.
- **Off:** Administrator, Manage Server, Manage Roles, Manage Channels,
  Mention @everyone, @here and All Roles, and everything else.
- Ban Members is also what `/appeal list`, `/appeal view` and `/appeal review`
  require.

#### `Trial Moderator`

- **Allowed:** Timeout Members, Manage Messages, Manage Threads and Posts,
  Bypass Slowmode, Move Members.
- **Off:** Kick Members, Ban Members, View Audit Log and everything else.
  Promote to `Moderator` after the trial.

#### `Support Team`

- **Allowed:** Manage Threads and Posts, Pin Messages.
- **Off:** everything else, including Manage Messages server-wide (they get
  it only in the support channels, through overwrites in section 5).
- Manage Threads and Posts lets them close, lock and tag forum posts and see
  ModMail's private threads.

#### `AegisDeno` (bot role)

Set the role to exactly the permissions of the invite at
https://aegis-d7af.fadehost.app/invite, permissions integer `1460691659830`.
Decoded, that is these 16 and nothing else:

| Permission (Discord name) | Flag |
|---|---|
| Kick Members | `KickMembers` |
| Ban Members | `BanMembers` |
| Manage Channels | `ManageChannels` |
| Manage Server | `ManageGuild` |
| View Channels | `ViewChannel` |
| Send Messages and Create Posts | `SendMessages` |
| Manage Messages | `ManageMessages` |
| Embed Links | `EmbedLinks` |
| Attach Files | `AttachFiles` |
| Read Message History | `ReadMessageHistory` |
| Manage Nicknames | `ManageNicknames` |
| Manage Roles | `ManageRoles` |
| Manage Threads and Posts | `ManageThreads` |
| Create Private Threads | `CreatePrivateThreads` |
| Send Messages in Threads and Posts | `SendMessagesInThreads` |
| Timeout Members | `ModerateMembers` |

The role on the server today has `1462910446646`: those 16 plus Mute
Members, Change Nickname and Use Application Commands. Switch those three off
to match the invite. Keep Manage Server on: Discord AutoMod rules
(`/automod discord`) and `/incident start pause_invites:true` need it.

Aegis does not need Administrator, and a bot role with Administrator would let
anyone who takes over the bot token do anything on the server.

#### `Bots`

- **Allowed:** nothing. It only groups other bots in the member list. A bot's
  own managed role carries its permissions.

#### `Server Booster`

- **Allowed:** nothing extra. Boosters already hold `Member`. Discord creates
  and manages this role.

#### `Contributor`

- **Allowed:** nothing extra. It is a badge. Hand it out with `/rolepanel`
  or by hand.

#### `Member`

- **Allowed:** View Channels, Create Invite, Change Nickname, Send Messages
  and Create Posts, Send Messages in Threads and Posts, Create Public Threads,
  Embed Links, Attach Files, Add Reactions, Use External Emojis, Use External
  Stickers, Read Message History, Use Application Commands, Send Voice
  Messages, Connect, Speak, Video, Use Voice Activity.
- **Off:** Create Private Threads, Mention @everyone, @here and All Roles,
  Send Text-to-Speech Messages, Create Polls, Use Soundboard, Use External
  Sounds, Use Activities, Use External Apps, Create Events, Create
  Expressions and every management permission.

#### `@everyone`

- **Allowed:** View Channels, Read Message History, Use Application Commands.
- **Off:** everything else. Today `@everyone` has 30 permissions switched on,
  including Mention @everyone, @here and All Roles, Create Events, Create
  Expressions, Use Soundboard and Use External Apps. Turn all of those off;
  `Member` gives verified people what they need.
- View Channels stays on at server level because the category overwrites in
  section 5 decide what `@everyone` actually sees.

### 4.3 Role order and why it matters to Aegis

Discord lets a role (or a bot) act only on roles below its own highest role.
For Aegis that means:

- `AegisDeno` must be **above `Member`** or `/verify` cannot give the role,
  and above `Contributor` and `Bots` if those are handed out through
  `/rolepanel` or `/temprole`.
- `AegisDeno` must be **above every role a normal member can have**, or
  `/timeout`, `/kick`, `/ban`, automod and the warning ladder fail on that
  member.
- `AegisDeno` sits **below all staff roles**. Aegis then never times out or
  kicks a staff member by mistake, and staff cannot be moderated by a
  compromised bot.
- A moderator can only act on members whose highest role is below their own,
  so `Moderator` stays above `Support Team`, `Contributor` and `Member`.

Today `AegisDeno` is at position 1, directly above `@everyone` and below the
four staff roles. New roles are created at the bottom, so create `Member`,
`Contributor` and `Bots` and then drag `AegisDeno` above them, or drag them
below `AegisDeno`. Create `Support Team` and `Trial Moderator` and drag them
above `AegisDeno`.

---

## 5. Categories and channels

### 5.1 How to read the permission tables

Each channel has a table of overwrites: **Allow** is a green tick, **Deny** a
red cross, and a role that is not listed (or a permission not named) is left
on the grey slash, so it comes from the category or the server. "Synced" means
the channel copies its category's overwrites and adds nothing.

`Founder / Owner` is never listed; Administrator ignores overwrites.
Staff roles that are not listed in a public channel use their `Member`
permissions there.

Short names used below: **View** = View Channel, **Send** = Send Messages
(on a forum: Send Messages and Create Posts), **Send in Threads** = Send
Messages in Threads and Posts, **Public Threads** / **Private Threads** =
Create Public / Private Threads, **Embed** = Embed Links, **Attach** = Attach
Files, **React** = Add Reactions, **Ext Emojis** = Use External Emojis,
**Mention All** = Mention @everyone, @here and All Roles, **Manage Msgs** =
Manage Messages, **Manage Threads** = Manage Threads and Posts, **History** =
Read Message History, **App Cmds** = Use Application Commands.

### 5.2 START HERE (category, new)

Read-only information. `#verify` and `#rules` are the only channels an
unverified person can see.

Category overwrites:

| Role | Allow | Deny |
|---|---|---|
| `@everyone` | | View, Send, Send in Threads, Public Threads, Private Threads, React |
| `Member` | View, History, React | |
| `Head Moderator`, `Lead Developer` | Send, Embed, Attach, Mention All | |
| `AegisDeno` | View, Send, Embed, Attach, History | |

#### `verify`

- **Type:** text. **Slowmode:** off. **Position:** first channel in the
  server, so it is what new members see.
- **Purpose:** holds the Aegis verification panel. Nobody types here.

`#verify`
```text
Press Verify below to unlock the server. It is a one-click check that keeps raid bots out. Once you are verified this channel disappears and the rest of the server opens. Not verified within 24 hours? You are removed, and can rejoin any time with https://discord.gg/kyRXD5S89N
```

| Role | Allow | Deny |
|---|---|---|
| `@everyone` | View, History | Send, Send in Threads, Public Threads, Private Threads, React, App Cmds |
| `Member` | | View |
| `Trial Moderator`, `Moderator`, `Head Moderator`, `Lead Developer`, `Support Team` | View | |
| `AegisDeno` | View, Send, Embed, History | |

Staff hold `Member`, which denies View here; their own role's Allow wins, so
they still see the channel.

#### `rules`

- **Type:** text. **Slowmode:** off. Set as the Community rules channel.
- **Purpose:** the rules in section 7, as one post from staff.

`#rules`
```text
Read before chatting. Follow Discord's Terms of Service and treat everyone with respect. Breaking a rule gets a warning first; repeated warnings lead to a timeout, a kick or a ban.
```

| Role | Allow | Deny |
|---|---|---|
| `@everyone` | View, History | Send, Send in Threads, Public Threads, Private Threads, React |
| `Member` | React | |
| `Head Moderator`, `Lead Developer` | Send, Embed | |

#### `announcements`

- **Type:** announcement (needs Community on). **Slowmode:** off.
- **Purpose:** releases, outages and maintenance. Other servers can press
  Follow to get these posts in their own channel. Posted with `/announce`
  using `crosspost:true`, or by hand.

`#announcements`
```text
Official Aegis news: releases, outages and maintenance. Press Follow to get these posts in your own server. Release notes: https://aegis-d7af.fadehost.app/changelog - Live status: https://aegis-d7af.fadehost.app/status
```

| Role | Allow | Deny |
|---|---|---|
| Synced with START HERE, plus: | | |
| `AegisDeno` | Mention All | |

`AegisDeno` needs Mention All here only so that `/announce` with a `ping` of
`@everyone` actually pings. Nowhere else.

#### `getting-started`

- **Type:** text. **Slowmode:** off.
- **Purpose:** a short guide for adding Aegis to your own server: invite,
  `/preset apply`, `/logging channel`, `/verify setup`, `/ticket setup`,
  `/automod status`, then `/diagnostics` to check permissions.
- **Overwrites:** synced with START HERE.

`#getting-started`
```text
New to Aegis? Add it from https://aegis-d7af.fadehost.app/invite, apply a preset with /preset apply, then check everything with /diagnostics. Every command is at https://aegis-d7af.fadehost.app/commands and the full guide is at https://aegis-d7af.fadehost.app/docs
```

#### `links-and-faq`

- **Type:** text. **Slowmode:** off.
- **Purpose:** the trusted list of official links (section 11) and short
  answers to the questions asked most in `#setup-help`. Anything claiming to
  be Aegis that is not listed here is fake.
- **Overwrites:** synced with START HERE.

`#links-and-faq`
```text
Official Aegis links. Website: https://aegis-d7af.fadehost.app/ - Invite: https://aegis-d7af.fadehost.app/invite - Dashboard: https://aegis-d7af.fadehost.app/dashboard - Docs: https://aegis-d7af.fadehost.app/docs - Status: https://aegis-d7af.fadehost.app/status - Source: https://github.com/watispro1/aegis-discord-bot - Support server: https://discord.gg/kyRXD5S89N. Any other site claiming to be Aegis is fake.
```

#### `changelog`

- **Type:** text. **Slowmode:** off.
- **Purpose:** one short post per release: version, date, the main changes
  and a link to the full notes. Long-form news stays in `#announcements`.
- **Overwrites:** synced with START HERE.

`#changelog`
```text
One post per Aegis release with the version, date and main changes. Full history: https://aegis-d7af.fadehost.app/changelog - Dashboard changes: https://aegis-d7af.fadehost.app/dashboard/changelog
```

From 3.16.0 the bot posts here itself on startup when its version is newer
than the last one it posted (`RELEASE_ANNOUNCE_CHANNEL_ID`, default: this
channel, `1576731778566328500`, found by name). It needs View Channel, Send
Messages, Embed Links and Read Message History here. Repost with
`/developer announce-release`.

### 5.3 COMMUNITY (the existing "Text Channels" category, renamed)

Category overwrites:

| Role | Allow | Deny |
|---|---|---|
| `@everyone` | | View |
| `Member` | View | |
| `AegisDeno` | View, Send, Embed, Attach, History | |

Members' sending, reacting and thread permissions come from the `Member`
role. Mention All stays off for `Member` everywhere.

#### `general`

- **Type:** text. **Exists today** (ID `1572786817336475793`, no topic, no
  overwrites). **Slowmode:** off; use `/slowmode set` when it gets busy.
- **Purpose:** the main chat: Discord servers, bots, moderation ideas, and
  anything else that fits the rules.
- **Overwrites:** synced with COMMUNITY.

`#general`
```text
General chat about Discord servers, bots, moderation and tech. Questions about Aegis go in #setup-help, private ones in #open-a-ticket, and command tests in #bot-commands.
```

#### `bot-commands`

- **Type:** text. **Slowmode:** 3 seconds.
- **Purpose:** try Aegis without cluttering chat: `/help`, `/ping`,
  `/serverinfo`, `/userinfo`, `/poll` and the rest.
- **Overwrites:** synced with COMMUNITY.

`#bot-commands`
```text
Try Aegis commands here. Start with /help or browse https://aegis-d7af.fadehost.app/commands. Other bots are welcome too; keep the spam down.
```

#### `suggestions`

- **Type:** text. **Slowmode:** off (members cannot type).
- **Purpose:** quick feature ideas. Members run `/suggest submit`; Aegis
  posts the idea with vote buttons. `Lead Developer` reviews with
  `/suggest consider`, `/suggest approve` and `/suggest deny` (these need
  Manage Server), and the author gets a DM. Ideas that need a longer write-up
  go to `#feature-requests`.

`#suggestions`
```text
Quick ideas for Aegis. Run /suggest submit to post one idea at a time and vote with the buttons. Staff reply with a decision and a reason. Longer proposals go in #feature-requests.
```

| Role | Allow | Deny |
|---|---|---|
| `@everyone` | | View |
| `Member` | View, History, App Cmds | Send, Send in Threads, Public Threads, Private Threads, React |
| `Lead Developer` | Send, Manage Msgs | |
| `AegisDeno` | View, Send, Embed, Attach, History | |

Slash commands still work with Send denied, because Use Application Commands
is a separate permission.

#### `polls`

- **Type:** text. **Slowmode:** off.
- **Purpose:** polls from staff about priorities and server decisions, made
  with `/poll`. Members vote with the buttons on the poll.

`#polls`
```text
Polls from the team about what to build next and how the server runs. Vote with the buttons on each poll. Want to run your own? Try /poll in #bot-commands.
```

| Role | Allow | Deny |
|---|---|---|
| `@everyone` | | View |
| `Member` | View, History | Send, Send in Threads, Public Threads, Private Threads, React, App Cmds |
| `Moderator`, `Head Moderator`, `Lead Developer` | Send, App Cmds | |
| `AegisDeno` | View, Send, Embed, Attach, History | |

#### `showcase`

- **Type:** text. **Slowmode:** 60 seconds.
- **Purpose:** members show off their server setups, welcome cards, panels
  and dashboards built with Aegis. Reply in a thread to keep it tidy.

`#showcase`
```text
Show your server setup, welcome cards, ticket panels or dashboard built with Aegis. One post per minute; reply in a thread. Hide member names and IDs in screenshots. No invite links.
```

| Role | Allow | Deny |
|---|---|---|
| `@everyone` | | View |
| `Member` | View, Send, Attach, Embed, Public Threads, Send in Threads, React, History | |
| `AegisDeno` | View, Send, Embed, Attach, History | |

### 5.4 SUPPORT CENTER (category, new)

Category overwrites:

| Role | Allow | Deny |
|---|---|---|
| `@everyone` | | View |
| `Member` | View, History | |
| `Support Team` | Send, Embed, Attach, Manage Msgs, Manage Threads, Pin Messages | |
| `AegisDeno` | View, Send, Embed, Attach, History, Manage Threads | |

#### `open-a-ticket`

- **Type:** text. **Slowmode:** off.
- **Purpose:** the Aegis ticket panel. Pressing the button makes a private
  `ticket-<name>` channel that only the member, `Support Team`, Aegis and
  admins can see. Use it for private details, account problems, or
  questions about a moderation action here.
- Aegis creates ticket channels at the top of the channel list, outside any
  category, with their own overwrites (`@everyone` denied View; the member and
  `Support Team` allowed View, Send, History, Attach; `Support Team` also
  Embed). Moderators who take tickets need `Support Team` too.

`#open-a-ticket`
```text
Need private help? Press the button to open a ticket that only you and the support team can see. Use it for logs, your server's setup, account problems or a question about a moderation action. Never send a bot token or a password.
```

| Role | Allow | Deny |
|---|---|---|
| `@everyone` | | View |
| `Member` | View, History | Send, Send in Threads, Public Threads, Private Threads, React |
| `Support Team` | Send, Manage Msgs | |
| `AegisDeno` | View, Send, Embed, Attach, History | |

#### `setup-help`

- **Type:** forum. **Post slowmode** (how often one person can open a post):
  10 minutes. **Message slowmode inside posts:** off.
- **Tags** (require a tag on new posts): Verification, Tickets, Logging,
  Automod, Welcome, Dashboard, Other, Solved (moderated: only `Support Team`
  can apply it).
- **Purpose:** public setup and troubleshooting questions, one post per
  problem. This is the channel that the old server's setup-help got wrong:
  members there could not post. Here `Member` is allowed both Send (which on a
  forum is "Create Posts") and Send in Threads.
- Default sort: latest activity. Default layout: list.

`#setup-help`
```text
One post per problem. Include what you were trying to do, the exact command you ran, any error text, and your server ID from /serverinfo. Check https://aegis-d7af.fadehost.app/docs first. Private details belong in #open-a-ticket. Mark your post Solved when it is fixed.
```

| Role | Allow | Deny |
|---|---|---|
| `@everyone` | | View |
| `Member` | View, Send, Send in Threads, Embed, Attach, React, Ext Emojis, History | Mention All |
| `Support Team` | Manage Msgs, Manage Threads, Pin Messages | |
| `AegisDeno` | View, Send, Send in Threads, Embed, Attach, History, Manage Threads | |

#### `bug-reports`

- **Type:** forum. **Post slowmode:** 10 minutes. **Inside posts:** off.
- **Tags** (required): Bot, Dashboard, Website, Confirmed, Fixed, Can't
  reproduce (the last three moderated).
- **Purpose:** bug reports that are fine to make public. Anything that can be
  reproduced is also worth filing on GitHub. Security problems never go here.

`#bug-reports`
```text
One post per bug. Include the Aegis version from /about, the exact command or page, what you expected, what happened, and any error text with IDs and tokens removed. Security problems: https://aegis-d7af.fadehost.app/security instead. GitHub issues: https://github.com/watispro1/aegis-discord-bot
```

| Role | Allow | Deny |
|---|---|---|
| `@everyone` | | View |
| `Member` | View, Send, Send in Threads, Embed, Attach, React, History | Mention All |
| `Support Team` | Manage Msgs, Manage Threads, Pin Messages | |
| `AegisDeno` | View, Send, Send in Threads, Embed, Attach, History | |

#### `feature-requests`

- **Type:** forum. **Post slowmode:** 30 minutes. **Inside posts:** off.
- **Tags** (required): Moderation, Automod, Tickets, Logging, Dashboard,
  Community, Planned, Declined (the last two moderated).
- **Purpose:** longer proposals that need discussion: the problem, who has
  it, and how it should work. Quick one-line ideas go through `/suggest
  submit` in `#suggestions`.

`#feature-requests`
```text
Longer feature proposals that need discussion. Describe the problem, who runs into it and how you would like it to work. Quick one-line ideas go through /suggest submit in #suggestions. Staff tag posts Planned or Declined with a reason.
```

| Role | Allow | Deny |
|---|---|---|
| `@everyone` | | View |
| `Member` | View, Send, Send in Threads, Embed, Attach, React, History | Mention All |
| `Support Team` | Manage Threads, Pin Messages | |
| `Lead Developer` | Manage Msgs, Manage Threads | |
| `AegisDeno` | View, Send, Send in Threads, Embed, History | |

### 5.5 VOICE (the existing "Voice Channels" category, renamed)

Category overwrites:

| Role | Allow | Deny |
|---|---|---|
| `@everyone` | | View, Connect |
| `Member` | View, Connect, Speak, Video, Use Voice Activity | Use Soundboard, Use External Sounds, Use Activities |
| `Moderator`, `Head Moderator`, `Lead Developer` | Mute Members, Deafen Members, Move Members | |

#### `General` (voice)

- **Type:** voice. **Exists today** (ID `1572786817336475794`). **User
  limit:** none. **Text chat in voice:** members can send (from `Member`).
- **Purpose:** hanging out and talking.
- **Overwrites:** synced with VOICE.

#### `Support Voice`

- **Type:** voice. **User limit:** 4.
- **Purpose:** a support helper and a member screen-sharing a setup problem.
  Agree on a time in the ticket or forum post first.

| Role | Allow | Deny |
|---|---|---|
| Synced with VOICE, plus: | | |
| `Support Team` | Priority Speaker, Move Members | |

### 5.6 STAFF (category, new, hidden from members)

Category overwrites:

| Role | Allow | Deny |
|---|---|---|
| `@everyone` | | View |
| `Trial Moderator`, `Support Team`, `Moderator`, `Head Moderator`, `Lead Developer` | View, Send, Send in Threads, Public Threads, Embed, Attach, React, History, App Cmds | |
| `AegisDeno` | View, Send, Embed, Attach, History | |

`Member` gets nothing here, so the `@everyone` deny hides the category from
everyone without a staff role.

#### `staff-chat`

- **Type:** text. **Slowmode:** off.
- **Purpose:** day-to-day staff talk, handovers, and running Aegis setup
  commands so their replies never land in public chat.
- **Overwrites:** synced with STAFF.

`#staff-chat`
```text
Staff only. Day-to-day talk, handovers, and the place to run Aegis setup and test commands (/diagnostics, /logging status, /config overview) so nothing lands in public chat. Never paste tokens or passwords.
```

#### `staff-announcements`

- **Type:** text. **Slowmode:** off. Set as Discord's Community updates
  channel, so Discord's notices to server staff arrive here too.
- **Purpose:** rule changes, schedules and decisions from the leads. Read
  and react only for everyone else.

`#staff-announcements`
```text
Decisions, rule changes and schedules from the leads, plus Discord's own notices for community servers. Read and react; discuss in #staff-chat.
```

| Role | Allow | Deny |
|---|---|---|
| Synced with STAFF, plus: | | |
| `Trial Moderator`, `Support Team`, `Moderator` | | Send, Public Threads |
| `Head Moderator`, `Lead Developer` | Send, Mention All | |

A Head Moderator who also holds `Moderator` can still post: when two roles
disagree, the Allow wins.

#### `appeals-review`

- **Type:** text. **Slowmode:** off.
- **Purpose:** reviewing ban appeals. When Aegis bans someone it sends them
  an appeal code by DM; they send their side with `/appeal submit`. Aegis does
  not post appeals into a channel, so staff run `/appeal list`, `/appeal view`
  and `/appeal review` here and discuss before deciding.

`#appeals-review`
```text
Ban appeals. Run /appeal list to see pending ones, /appeal view to read one, and discuss here before anyone runs /appeal review. The person who made the ban does not decide their own appeal.
```

| Role | Allow | Deny |
|---|---|---|
| Synced with STAFF, plus: | | |
| `Trial Moderator`, `Support Team` | | View |
| `Moderator`, `Head Moderator`, `Lead Developer` | View | |

The `/appeal` review commands need Ban Members, which only Moderator and up
have.

#### `modmail`

- **Type:** text. **Slowmode:** off.
- **Purpose:** Aegis ModMail. A member who DMs Aegis gets a private thread
  here; staff answer with `/modmail reply` and close with `/modmail close`.
- Private threads are visible only to people added to them and to people with
  Manage Threads and Posts on this channel, which is why `Support Team` gets it.

`#modmail`
```text
ModMail threads. Members DM Aegis and each conversation opens as a private thread here. Answer with /modmail reply (anonymous:true hides your name) and finish with /modmail close. Saved replies: /modmail snippet use.
```

| Role | Allow | Deny |
|---|---|---|
| Synced with STAFF, plus: | | |
| `Trial Moderator` | | View |
| `Support Team`, `Moderator`, `Head Moderator`, `Lead Developer` | Manage Threads, Send in Threads | |
| `AegisDeno` | Private Threads, Send in Threads, Manage Threads | |

#### `bot-status`

- **Type:** text. **Slowmode:** off.
- **Purpose:** the bot's health for staff: deploys, outages, restarts, and
  anything odd from `/diagnostics` or `/ping`. Aegis has no command that posts
  here automatically; `Lead Developer` posts, or adds a channel webhook for an
  uptime monitor (Manage Webhooks is on `Lead Developer`).

`#bot-status`
```text
Aegis health for staff: deploys, restarts, outages and uptime alerts. Public status page: https://aegis-d7af.fadehost.app/status. If Aegis looks down, check there first, then tell the Lead Developer here.
```

| Role | Allow | Deny |
|---|---|---|
| Synced with STAFF, plus: | | |
| `Trial Moderator`, `Support Team`, `Moderator`, `Head Moderator` | | Send, Public Threads |
| `Lead Developer` | Send, Manage Msgs | |

#### `Staff Voice`

- **Type:** voice. **User limit:** none.
- **Purpose:** staff calls.

| Role | Allow | Deny |
|---|---|---|
| `@everyone` | | View, Connect |
| `Trial Moderator`, `Support Team`, `Moderator`, `Head Moderator`, `Lead Developer` | View, Connect, Speak, Video, Use Voice Activity | |

### 5.7 LOGS (category, new, hidden from members)

Every log channel is read-only for people. Only Aegis (and Discord's own
AutoMod) write here.

Category overwrites:

| Role | Allow | Deny |
|---|---|---|
| `@everyone` | | View |
| `Moderator`, `Head Moderator`, `Lead Developer` | View, History | Send, Send in Threads, Public Threads, Private Threads, React |
| `AegisDeno` | View, Send, Embed, Attach, History | |

Aegis checks for View, Send and Embed Links when you point it at a log
channel, and needs Attach Files for transcripts and long deleted messages.

#### `mod-logs`

- **Type:** text. **Slowmode:** off.
- **Written by:** Aegis's main log channel (`/logging channel`). It receives
  the **Mod Actions** category: bans, kicks, warnings, timeouts, Aegis automod
  hits, verification kicks, tickets opened, ModMail closed. Every category
  that has no channel of its own (see the next channels) also falls back
  here. The weekly `/digest` posts here by default.

`#mod-logs`
```text
Aegis moderation log: bans, kicks, warnings, timeouts, automod actions, verification kicks, tickets and ModMail. Read only. Look up a case with /case view or a member's history with /case user.
```

| Role | Allow | Deny |
|---|---|---|
| Synced with LOGS, plus: | | |
| `Trial Moderator` | View, History | Send, React |

#### `message-logs`

- **Type:** text. **Slowmode:** off.
- **Written by:** the **Message Edits** and **Msg Deletes** log categories.
  A category gets its own channel on the dashboard only: Dashboard → this
  server → Settings → Logging, channel per category. There is no slash command
  for it.

`#message-logs`
```text
Edited and deleted messages, including bulk purges, with the old content. Read only, and private: do not quote it outside staff channels.
```

- **Overwrites:** synced with LOGS (no `Trial Moderator`, because it holds
  members' deleted messages).

#### `server-logs`

- **Type:** text. **Slowmode:** off.
- **Written by:** the **Role Changes**, **Channel Events** and **Voice
  Activity** categories, pointed here on the dashboard's Logging page. Voice
  Activity is off by default; switch it on with `/logging category`.

`#server-logs`
```text
Server changes: roles given or removed, channels created, deleted or renamed, and voice joins, leaves and moves. Read only.
```

- **Overwrites:** synced with LOGS.

#### `member-logs`

- **Type:** text. **Slowmode:** off.
- **Written by:** the **Member Joins** and **Member Leaves** categories,
  pointed here on the dashboard's Logging page.

`#member-logs`
```text
Members joining and leaving, with account age, so raid waves and alt accounts are easy to spot. Read only.
```

| Role | Allow | Deny |
|---|---|---|
| Synced with LOGS, plus: | | |
| `Trial Moderator` | View, History | Send, React |

#### `ticket-transcripts`

- **Type:** text. **Slowmode:** off.
- **Written by:** the ticket system, not the logging module. Set with
  `/ticket settings log_channel:#ticket-transcripts transcripts:true`. Each
  closed ticket posts an HTML transcript here (and the member gets a copy by
  DM if their DMs are open).

`#ticket-transcripts`
```text
Transcripts of closed support tickets, one HTML file per ticket. Read only. Transcripts can hold private server details; do not share them outside staff channels.
```

| Role | Allow | Deny |
|---|---|---|
| Synced with LOGS, plus: | | |
| `Support Team` | View, History | Send, React |

#### `automod-logs`

- **Type:** text. **Slowmode:** off.
- **Written by:** Discord's built-in AutoMod, not Aegis. In Server Settings →
  AutoMod, set each rule's "Send an alert" channel to `#automod-logs`. Aegis's
  own automod (`/automod`) has no separate log category: its hits are part of
  Mod Actions and go to `#mod-logs`.

`#automod-logs`
```text
Alerts from Discord's built-in AutoMod (blocked words, spam, mention raids). Aegis automod actions are in #mod-logs. Read only.
```

| Role | Allow | Deny |
|---|---|---|
| Synced with LOGS, plus: | | |
| `Trial Moderator` | View, History | Send, React |

---

## 6. Where Aegis writes: logs and staff tools

| Channel | What writes there | Command or setting that points Aegis at it |
|---|---|---|
| `#verify` | Verification panel | `/verify setup` |
| `#open-a-ticket` | Ticket panel | `/ticket setup` |
| `#suggestions` | Suggestions with vote buttons | `/suggest setup` |
| `#announcements` | Release posts | `/announce` (run each time) |
| `#polls` | Polls | `/poll` (run each time) |
| `#modmail` | ModMail private threads | `/modmail setup` |
| `#mod-logs` | Mod Actions, plus any category without its own channel, plus the weekly digest | `/logging channel`, `/digest setup` |
| `#message-logs` | Message Edits, Msg Deletes | Dashboard → Settings → Logging |
| `#server-logs` | Role Changes, Channel Events, Voice Activity | Dashboard → Settings → Logging |
| `#member-logs` | Member Joins, Member Leaves | Dashboard → Settings → Logging |
| `#ticket-transcripts` | Ticket transcripts on close | `/ticket settings` |
| `#automod-logs` | Discord AutoMod alerts (not Aegis) | Server Settings → AutoMod |
| `#appeals-review` | Nothing automatic | Staff run `/appeal list` here |
| `#bot-status` | Nothing automatic | Staff posts or an uptime webhook |

The commands, in the order to run them (all from `#staff-chat`, by someone
with Manage Server, so `Lead Developer` or the owner):

Verification:

```bash
/verify setup channel:#verify verified_role:@Member type:One-Click Button kick_unverified_minutes:1440
/verify info
```

Tickets, answered by `Support Team`, transcripts kept:

```bash
/ticket setup channel:#open-a-ticket staff_role:@Support Team title:Aegis Support
/ticket settings log_channel:#ticket-transcripts autoclose_hours:48 transcripts:true
```

Suggestions:

```bash
/suggest setup channel:#suggestions
```

Logging. `/logging channel` sets the main channel and turns logging on; then
make sure every category is on and test the ones that have their own
channel once the dashboard step is done:

```bash
/logging channel channel:#mod-logs
/logging category category:Voice Activity enabled:true
/logging status
/logging test
/logging test category:Msg Deletes
/logging test category:Member Joins
/logging test category:Role Changes
```

ModMail, with `Support Team` pinged on new threads:

```bash
/modmail setup channel:#modmail role:@Support Team ping_staff:true
```

Weekly moderation digest:

```bash
/digest setup channel:#mod-logs day:Monday hour:9 timezone:America/Chicago
```

Automod and the warning ladder. Staff sit above Aegis, so Aegis cannot time
them out anyway, but exempting the roles stops it deleting their messages:

```bash
/automod status
/automod exempt addrole role:@Support Team
/automod exempt addrole role:@Moderator
/automod exempt addchannel channel:#bot-commands
/escalation add warnings:3 action:Timeout duration:60
/escalation add warnings:5 action:Ban
/escalation toggle enabled:true
```

Checks after any change to the server or the bot:

```bash
/diagnostics
/config overview
/logging status
/escalation status
/about
```

Day-to-day staff commands:

```bash
/ticket claim
/ticket close reason:Resolved
/modmail reply message:Thanks, we are looking into it anonymous:true
/modmail close reason:Resolved
/appeal list status:Pending
/suggest list
/announce channel:#announcements message:Aegis 3.15.2 is out, see the changelog on the website title:Aegis 3.15.2 crosspost:true
```

---

## 7. Server rules

Post these in `#rules`:

1. **Follow Discord's Terms of Service and Community Guidelines.**
   https://dis.gd/tos and https://dis.gd/guidelines
2. **Be respectful.** No harassment, hate speech, slurs or personal attacks.
   Disagree about ideas, not people.
3. **No advertising.** No server invites, promotions or unsolicited DMs to
   members. Showing an Aegis setup in `#showcase` is fine; an invite to it is
   not.
4. **Keep it safe for work.** No NSFW content, gore, or suspicious or
   phishing links anywhere.
5. **No spam or mass mentions.** Do not flood, spam emoji, or ping staff
   roles or large groups without a real reason.
6. **Use the right channel.** Questions in `#setup-help`, private problems in
   `#open-a-ticket`, bugs in `#bug-reports`, ideas through `/suggest submit`,
   command tests in `#bot-commands`.
7. **Never share secrets.** Staff will never ask for a bot token, a password
   or a database string. Anyone who does is not staff.
8. **Voice etiquette.** No soundboard spam, screaming or loud background
   noise.
9. **Follow staff instructions.** If you disagree with a moderation action,
   open a ticket instead of arguing in chat.

Warnings are logged by Aegis. With the ladder in section 6, 3 warnings mean a
one-hour timeout and 5 mean a ban; warnings expire as set by
`/escalation expiry`. Bans can be appealed with the code Aegis sends by DM.

---

## 8. Getting help and reporting bugs

1. **Check the docs.** https://aegis-d7af.fadehost.app/docs covers setup and
   every module, https://aegis-d7af.fadehost.app/commands lists every
   command. In your own server, `/help` explains a command and `/diagnostics`
   shows which permissions Aegis is missing.
2. **Is it down?** Check https://aegis-d7af.fadehost.app/status. Outages are
   posted in `#announcements`.
3. **Public question:** a post in `#setup-help`.
4. **Private question:** a ticket in `#open-a-ticket`, or DM Aegis to open
   ModMail.
5. **Bugs:** a post in `#bug-reports` with the version from `/about`, or a
   GitHub issue at https://github.com/watispro1/aegis-discord-bot/issues.
6. **Security problems:** never in public. Follow
   https://aegis-d7af.fadehost.app/security.

---

## 9. What exists today and what to create

Read from the Discord API on 2026-11-29.

**Exists today:**

| Thing | Current state | What happens to it |
|---|---|---|
| Category "Text Channels" | no overwrites | Rename to COMMUNITY, add the overwrites in 5.3 |
| `#general` (text) | no topic, no overwrites, the invite's channel | Keep; move into COMMUNITY, set topic, sync |
| Category "Voice Channels" | no overwrites | Rename to VOICE, add the overwrites in 5.5 |
| `General` (voice) | no overwrites | Keep; sync with VOICE |
| `Founder / Owner` | `#E74C3C`, hoisted, not mentionable, no permissions | Turn on Administrator |
| `Lead Developer` | `#9B59B6`, hoisted, mentionable, no permissions | Give the list in 4.2 |
| `Head Moderator` | `#E67E22`, hoisted, mentionable, no permissions | Give the list in 4.2 |
| `Moderator` | `#3498DB`, hoisted, mentionable, no permissions | Give the list in 4.2 |
| `AegisDeno` (bot) | position 1, permissions `1462910446646` | Reduce to `1460691659830` (4.2) |
| `@everyone` | 30 permissions on, including Mention @everyone | Reduce to the three in 4.2 |
| Invite `kyRXD5S89N` | on `#general`, never expires | Keep |
| Server settings | verification None, media filter off, mentions-only notifications, no 2FA requirement, Community off, 3 members | Change as in section 3 |

**To create:**

- Roles: `Trial Moderator` (optional), `Support Team`, `Bots`,
  `Contributor`, `Member`. (`Server Booster` appears by itself.)
- Categories: START HERE, SUPPORT CENTER, STAFF, LOGS.
- START HERE: `#verify`, `#rules`, `#announcements` (announcement type),
  `#getting-started`, `#links-and-faq`, `#changelog`.
- COMMUNITY: `#bot-commands`, `#suggestions`, `#polls`, `#showcase`.
- SUPPORT CENTER: `#open-a-ticket`, `#setup-help` (forum), `#bug-reports`
  (forum), `#feature-requests` (forum).
- VOICE: `Support Voice`.
- STAFF: `#staff-chat`, `#staff-announcements`, `#appeals-review`,
  `#modmail`, `#bot-status`, `Staff Voice`.
- LOGS: `#mod-logs`, `#message-logs`, `#server-logs`, `#member-logs`,
  `#ticket-transcripts`, `#automod-logs`.

That is 5 roles, 4 categories and 26 channels to add.

---

## 10. Setup checklist

Do it in this order. Changing permissions before the roles and channels
exist means doing it twice.

1. **Owner account:** turn on 2FA on the owner's Discord account (needed for
   step 3).
2. **Roles:** create `Support Team`, `Trial Moderator`, `Bots`,
   `Contributor` and `Member` with the colours and switches in 4.1. Order them
   as in 4.1 and check that `AegisDeno` is above `Bots`, `Contributor` and
   `Member` and below `Support Team`.
3. **Role permissions:** set each role's permissions exactly as in 4.2,
   starting with `@everyone` (three on, everything else off) and the
   `AegisDeno` role (the 15 from the invite).
4. **Server settings:** verification level Medium, explicit image filter on
   for all members, 2FA requirement for moderation on.
5. **Categories:** rename "Text Channels" to COMMUNITY and "Voice Channels" to
   VOICE; create START HERE, SUPPORT CENTER, STAFF and LOGS. Order: START HERE,
   COMMUNITY, SUPPORT CENTER, VOICE, STAFF, LOGS. Set each category's
   overwrites from section 5 before creating its channels, so new channels
   start synced.
6. **Channels:** create every channel in section 5 inside its category, paste
   its topic, set slowmode, forum tags and the extra overwrites listed under
   it. Move `#general` into COMMUNITY and press Sync.
7. **Community:** Server Settings → Enable Community; rules channel `#rules`,
   updates channel `#staff-announcements`. Then change `#announcements` to an
   announcement channel if it was created as text.
8. **System messages:** channel `#general`; join messages off, boost messages
   on.
9. **Aegis:** run the commands in section 6 in that order from
   `#staff-chat`.
10. **Per-category log channels:** Dashboard → this server → Settings →
    Logging: Message Edits and Msg Deletes → `#message-logs`; Role Changes,
    Channel Events and Voice Activity → `#server-logs`; Member Joins and
    Member Leaves → `#member-logs`; leave Mod Actions on the main channel.
    Then run the `/logging test` lines again.
11. **Discord AutoMod:** Server Settings → AutoMod; switch on the spam and
    mention-spam rules, and send alerts to `#automod-logs`.
12. **Posts:** post the rules (section 7) in `#rules`, the links (section 11)
    in `#links-and-faq`, a setup guide in `#getting-started`, and pin a "how to
    ask" post in `#setup-help`.
13. **Staff:** give each staff member their staff role and `Member`; give
    moderators who handle tickets `Support Team` as well.
14. **Test** with a second account, using the list in section 12.

---

## 11. Links

| What | Link |
|---|---|
| Support server | https://discord.gg/kyRXD5S89N |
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

The old `aegisdeno.fly.dev` address, the old `watispro1/aegisdeno` GitHub path
and the old `discord.gg/HwTbCYC4PM` invite are retired. Treat any other site
claiming to be Aegis as fake.

---

## 12. Checks after changing the server

With a second account that has no roles:

- [ ] https://discord.gg/kyRXD5S89N joins the server and shows only `#verify`
      and `#rules`.
- [ ] Pressing Verify gives `Member`; `#verify` disappears; START HERE,
      COMMUNITY, SUPPORT CENTER and VOICE appear; STAFF and LOGS do not.
- [ ] The account can post in `#general`, `#bot-commands` and `#showcase`,
      and cannot post in START HERE, `#suggestions` or `#polls`.
- [ ] It can open a post in `#setup-help`, `#bug-reports` and
      `#feature-requests`, and reply inside a post.
- [ ] `/suggest submit` posts in `#suggestions` with vote buttons.
- [ ] The ticket button opens a private channel that `Support Team` can see;
      closing it puts a transcript in `#ticket-transcripts`.
- [ ] A DM to Aegis opens a private thread in `#modmail` that `Support Team`
      can see.
- [ ] Editing and deleting a message shows up in `#message-logs`; leaving and
      rejoining shows up in `#member-logs`; a `/warn` shows up in `#mod-logs`.
- [ ] `/diagnostics` reports no missing permissions.
- [ ] This file is updated in the same pull request as any change to the plan.

Document version: 3.15.2, current state read from the Discord API on
2026-11-29.
