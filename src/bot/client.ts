import { deleteLogEmbed } from "../services/logFormat";
import { applyLowTrustRole, purgeGuildTrustData } from "../services/trustService";
import { leavePurgeAt, mongoPendingPurges } from "../services/guildData/departures";
import { Client, Partials, Collection, Events, GuildMember, Message, TextChannel, ActivityType, PresenceUpdateStatus } from "discord.js";
import { safeListener } from "../utils/safeListener";
import { botIntents, makeBotCache, BOT_SWEEPERS } from "./cacheOptions";
import "../types/augmentation"; // Ensure augmentation is loaded
import { logger } from "../utils/logger";
import { commands } from "../commands/loader";
import { executeCommand } from "../commands/executor";
import { dispatchContextMenu } from "../commands/contextMenus";
import { sendGuildLog } from "../services/logging";
import { processAutomod, processAutomodEdit } from "../services/automodExecution";
import { processAutoResponders } from "../services/autoResponderService";
import { buildEmbedFromSpec, renderTemplate } from "../services/embedSpec";
import { getGuildConfig } from "../services/configuration";
import { scheduleUnverifiedKick } from "../services/verificationService";
import { componentRouter } from "./interactions";
import { answerExpiredComponent } from "./interactions/expired";
import { registerStarboardEvents } from "./events/starboard";
import { registerServerLogs } from "./events/serverLogs";
import { registerChannelFeatureEvents } from "./events/channelFeatures";
import {
  watchlistOnJoin,
  watchlistOnLeave,
  watchlistOnMessage,
  watchlistOnMessageEdit,
  watchlistOnMessageDelete,
  watchlistOnRoleChange,
  watchlistOnVoiceJoin,
  startWatchlistSync,
} from "../services/watchlistService";
import { recordMemberMessage } from "../services/memberActivity";
import { touchTicketActivity } from "../services/ticketActivity";
import { isObfuscatedChannel } from "../utils/channels";
import { DEFAULT_ALLOWED_MENTIONS } from "./mentions";
import { isContentEdit } from "./eventFilters";
import { shouldLogMessageDelete, isDuplicateEvent } from "../services/deletedMessages";
import { incidentService, joinActionable } from "../services/incidentDiscord";
import { recordMemberFlow } from "../services/memberFlow";
import { handleModmailDM, relayPrefixedStaffMessage } from "../services/modmailService";
import { reconcileDigestTasks } from "../services/digestService";
import { assignWelcomeRole, assignWelcomeRoleAfterScreening, sendGoodbye } from "../services/memberGreetings";
import { handleGuildEntryHelp, sendJoinWelcome } from "../services/entryPoint";
import { softFail } from "../utils/softFail";
import { registerClientDiagnostics } from "./clientDiagnostics";
import { logMemberJoin } from "./events/memberJoinLog";
import { registerDiscordEntitlementEvents, syncDiscordEntitlements } from "../services/discordEntitlements";

/** Discord expects a presence update at least this often. */
const PRESENCE_REFRESH_MS = 5 * 60 * 1000;

export function createClient(): Client {
  const client = new Client({
    // GuildPresences is deliberately not requested; see botIntents() in cacheOptions.ts.
    intents: botIntents(),
    // Message, Channel and Reaction partials deliver reactions on messages that
    // are not in the cache (anything sent before the bot last started).
    // With the small message cache below, most edits, deletes and reactions
    // arrive for uncached messages; these partials keep them coming, and the
    // handlers fetch what they need (edit log, automod, starboard).
    partials: [Partials.Message, Partials.Channel, Partials.Reaction, Partials.GuildMember],
    // Bounded caches and sweepers for the 256 MB host (see cacheOptions.ts).
    makeCache: makeBotCache(),
    sweepers: BOT_SWEEPERS,
    // Safe default for every message, reply and webhook: user mentions ping,
    // but @everyone, @here and role mentions inside user-supplied text never do.
    // Features that are meant to ping a role or everyone opt in per message.
    allowedMentions: DEFAULT_ALLOWED_MENTIONS,
    // Emit a warning every 500 invalid (401/403/429) requests: Discord bans the
    // IP for an hour at 10,000 in ten minutes. Logged by clientDiagnostics.
    rest: { invalidRequestWarningInterval: 500 },
  });

  // Attach commands collection to client for easy access
  client.commands = new Collection();
  for (const [name, command] of commands) {
    client.commands.set(name, command);
  }

  return client;
}

export function setupEvents(client: Client): void {
  registerClientDiagnostics(client);
  registerStarboardEvents(client);
  registerServerLogs(client);
  // Opt-in sticky messages, auto-thread/auto-publish channels and nickname cleanup.
  registerChannelFeatureEvents(client);
  registerDiscordEntitlementEvents(client);

  // Ready
  client.once(Events.ClientReady, (c) => {
    logger.info(`logged in as ${c.user.tag} (${c.user.id})`);
    logger.info(`in ${c.guilds.cache.size} guild(s)`);

    applyPresence(c);
    startWatchlistSync();
    syncDiscordEntitlements(c).catch(err => logger.warn("Discord Entitlements sync failed:", err));
    // Restores incidents that ended while the bot was down and resumes expiry checks.
    incidentService(c).boot().catch(err => logger.error("Incident Mode boot failed:", err));
    // After the scheduler has restored saved tasks, recreate any weekly digest task that went missing.
    setTimeout(() => {
      reconcileDigestTasks(c).then(n => { if (n) logger.info(`Staff digest: rescheduled ${n} guild(s).`); })
        .catch(err => logger.warn("Staff digest reconcile failed:", err));
    }, 30_000).unref?.();
  });

  // Discord drops a presence that is not refreshed, so re-send it periodically.
  // Without this the activity silently reverts to "Playing something" defaults.
  const presenceInterval = setInterval(() => {
    if (client.isReady()) applyPresence(client);
  }, PRESENCE_REFRESH_MS);
  presenceInterval.unref?.();

  // Presence
  function applyPresence(c: Client): void {
    if (!c.user) return;

    const guildCount = c.guilds.cache.size;
    const userCount = c.guilds.cache.reduce((acc, g) => acc + (g.memberCount ?? 0), 0);

    try {
      c.user.setPresence({
        activities: [
          {
            name: guildCount === 1 ? "1 server" : `${guildCount} servers`,
            type: ActivityType.Watching,
          },
          {
            name: userCount > 0 ? `${userCount.toLocaleString()} members` : "over your server",
            type: ActivityType.Listening,
          },
        ],
        status: PresenceUpdateStatus.Online,
      });
    } catch (err) {
      logger.warn("Could not set presence:", err);
    }
  }

  // Interaction Deduplication Cache (60s sliding window)
  const processedInteractions = new Map<string, number>();
  const INTERACTION_CACHE_TTL_MS = 60_000;

  const dedupeSweepInterval = setInterval(() => {
    const now = Date.now();
    for (const [id, ts] of processedInteractions) {
      if (now - ts > INTERACTION_CACHE_TTL_MS) {
        processedInteractions.delete(id);
      }
    }
  }, 30_000);
  dedupeSweepInterval.unref?.();

  // Slash Commands
  client.on(Events.InteractionCreate, safeListener("interactionCreate", async (interaction) => {
    // Gateway retransmission guard
    if (processedInteractions.has(interaction.id)) {
      logger.debug(`Ignoring duplicate interaction delivery: ${interaction.id}`);
      return;
    }
    processedInteractions.set(interaction.id, Date.now());

    if (interaction.isAutocomplete()) {
      const command = client.commands.get(interaction.commandName);
      if (!command?.autocomplete) return;
      try {
        await command.autocomplete(interaction);
      } catch (error) {
        logger.warn(`Autocomplete failed for /${interaction.commandName}:`, error);
      }
    } else if (interaction.isChatInputCommand()) {
      const command = client.commands.get(interaction.commandName);
      if (!command) {
        logger.warn(`Unknown command: ${interaction.commandName}`);
        return;
      }
      await executeCommand(command, interaction);
    } else if (interaction.isContextMenuCommand()) {
      await dispatchContextMenu(interaction);
    } else if (interaction.isButton() || interaction.isAnySelectMenu() || interaction.isModalSubmit()) {
      const handled = await componentRouter.dispatch(interaction);
      // Unknown IDs may belong to a command's own collector; give it a moment,
      // then tell the member how to get fresh buttons instead of "Interaction failed".
      if (!handled) await answerExpiredComponent(interaction);
    }
  }));

  // Automod & Autoresponder (new messages)
  client.on(Events.MessageCreate, safeListener("messageCreate", async (message) => {
    if (message.author.bot || isDuplicateEvent("msg_create", message.id)) return;
    if (!message.guildId) {
      // ModMail: a DM to Thalor. Errors never reach the member as a crash.
      await handleModmailDM(client, message).catch(err => logger.warn("ModMail DM error:", err));
      return;
    }

    // ModMail: a staff message in a ticket thread starting with the relay prefix.
    if (message.channel.isThread()) {
      await relayPrefixedStaffMessage(client, message).catch(err => logger.warn("ModMail relay error:", err));
    }

    // Activity, ticket and Ghost Watch bookkeeping run for every message.
    // Track message count / last active (debounced, no content) & first message of the day
    const isFirstToday = await recordMemberMessage(message.guildId, message.author.id).catch(() => false);

    // Ticket inactivity clock: at most one write per channel per minute.
    touchTicketActivity(message.guildId, message.channelId);

    watchlistOnMessage(client, message, isFirstToday).catch(err =>
      logger.warn("Watchlist message error:", err)
    );

    // Automod has to run before the autoresponder, which returns early on a
    // trigger match; otherwise a blocked word next to a trigger gets through.
    const removed = await processAutomod(client, message).catch(err => {
      logger.error("Automod error (create):", err);
      return false;
    });
    if (removed) return;

    // A bare @mention or a typed help phrase gets the help card (and skips autoresponders).
    if (await handleGuildEntryHelp(client, message).catch(err => { logger.warn("Entry help error:", err); return false; })) return;

    await processAutoResponders(message).catch(err => {
      logger.error("Autoresponder error:", err);
      return false;
    });
  }));

  // Automod (edited messages)
  client.on(Events.MessageUpdate, safeListener("messageUpdate", async (oldMessage, newMessage) => {
    if (!newMessage.guildId) return;
    // Discord also sends an update when it attaches a link preview or the
    // message is pinned. Only a real content change counts as an edit; before
    // this, a link preview re-ran automod and sent a Ghost Watch "edited" alert.
    if (!isContentEdit(oldMessage, newMessage)) return;
    const editKey = `${newMessage.id}:${newMessage.editedTimestamp ?? ""}:${newMessage.content ?? ""}`;
    if (isDuplicateEvent("msg_edit_automod", editKey)) return;
    // Fetch partial to get full content
    const msg = newMessage.partial ? await newMessage.fetch().catch(() => null) : newMessage;
    if (!msg || msg.author?.bot) return;

    watchlistOnMessageEdit(client, msg).catch(err =>
      logger.warn("Watchlist edit error:", err)
    );

    await processAutomodEdit(client, msg).catch(err =>
      logger.error("Automod error (update):", err)
    );
  }));

  // Message Delete Logging
  client.on(Events.MessageDelete, safeListener("messageDelete", async (message) => {
    if (!message.guildId || message.author?.bot) return;
    if (!shouldLogMessageDelete(message.id)) return;

    if (message.author) {
      watchlistOnMessageDelete(client, message as Message).catch(err =>
        logger.warn("Watchlist delete error:", err)
      );
    }

    await sendGuildLog(client, message.guildId, deleteLogEmbed({
      guildId: message.guildId,
      channelId: message.channelId,
      messageId: message.id,
      author: message.author ? { tag: message.author.tag, id: message.author.id } : null,
      content: message.content ?? null,
      createdAt: message.createdTimestamp || null,
      attachments: [...(message.attachments?.values() ?? [])].map(a => a.name),
    }), "messageDeletes");
  }));

  // Member Join
  client.on(Events.GuildMemberAdd, safeListener("guildMemberAdd", async (member: GuildMember) => {
    if (isDuplicateEvent("member_join", `${member.guild.id}:${member.id}`, 30_000)) return;
    recordMemberFlow(member.guild.id, "join").catch(() => undefined);
    // Incident Mode first: a gated join gets no welcome or auto-role, and the
    // join counts toward the optional join-burst auto-trigger.
    const gate = await incidentService(client).onMemberJoin(member.guild.id, {
      userId: member.id,
      tag: member.user?.tag ?? member.id,
      isBot: member.user?.bot === true,
      createdAt: member.user?.createdAt ?? new Date(),
      actionable: joinActionable(member, "timeout") || joinActionable(member, "kick"),
    }).catch((err) => {
      logger.warn(`Incident join check failed in ${member.guild.id}:`, err);
      return { act: "none" as const, why: "error" };
    });

    // Join log with alt-account and returning-member hints (see services/joinRisk.ts).
    await logMemberJoin(client, member).catch(err => logger.warn(`Join log failed in ${member.guild.id}:`, err));

    watchlistOnJoin(client, member).catch(err => logger.warn("Watchlist join error:", err));
    if (gate.act !== "none") return;

    // Opt-in Trust Score low-trust role (off unless configured with /trust config).
    applyLowTrustRole(member).catch(err => logger.warn(`Low-trust role check failed in ${member.guild.id}:`, err));
    // Welcome and auto-role. A failed settings read skips only these, not the verification auto-kick below.
    const config = await getGuildConfig(member.guild.id).catch((err) => { logger.warn(`Welcome skipped in ${member.guild.id}: settings unavailable`, err); return null; });
    // Members still behind Discord's membership screening get the role once they pass it (see GuildMemberUpdate).
    if (config?.welcomeRoleId && !member.pending) await assignWelcomeRole(member, config.welcomeRoleId);

    if (config?.welcomeEnabled && config.welcomeChannelId) {
      let channel = member.guild.channels.cache.get(config.welcomeChannelId) as TextChannel | undefined;
      if (!channel) {
        channel = (await member.guild.channels.fetch(config.welcomeChannelId).catch(() => null)) as TextChannel | null ?? undefined;
      }
      if (channel && isObfuscatedChannel(channel)) {
        logger.warn(`Welcome channel ${config.welcomeChannelId} in ${member.guild.id} is hidden from Thalor (no View Channel); skipping the welcome message.`);
      } else if (channel) {
        const values = { user: `<@${member.user.id}>`, username: member.user.username, server: member.guild.name, memberCount: member.guild.memberCount };
        const content = renderTemplate(config.welcomeMessage, values).slice(0, 2000);
        const embeds = config.welcomeEmbed ? [buildEmbedFromSpec(config.welcomeEmbed, values)] : [];
        // Only the joining member may be pinged by a welcome; never roles or @everyone.
        await channel.send({ content: content || undefined, embeds, allowedMentions: { users: [member.user.id] } }).catch(softFail(`Welcome message in guild ${member.guild.id}`));
      }
    }

    // Unverified auto-kick is persisted through the scheduler so it survives restarts.
    await scheduleUnverifiedKick(client, member).catch(err =>
      logger.warn(`Failed to schedule verification auto-kick for ${member.id} in ${member.guild.id}:`, err),
    );
  }));

  // Member Update (role changes for Ghost Watch)
  client.on(Events.GuildMemberUpdate, safeListener("guildMemberUpdate", async (oldMember, newMember) => {
    await assignWelcomeRoleAfterScreening(oldMember, newMember).catch(err =>
      logger.warn(`Welcome role after screening failed in ${newMember.guild.id}:`, err));
    watchlistOnRoleChange(client, oldMember, newMember).catch(err =>
      logger.warn("Watchlist roleChange error:", err)
    );
  }));

  // Voice State Update (voice joins for Ghost Watch)
  client.on(Events.VoiceStateUpdate, safeListener("voiceStateUpdate", async (oldState, newState) => {
    if (newState.member?.user.bot) return;
    if (!oldState.channelId && newState.channelId) {
      watchlistOnVoiceJoin(client, newState).catch(err =>
        logger.warn("Watchlist voice join error:", err)
      );
    }
  }));

  // Member Leave
  client.on(Events.GuildMemberRemove, safeListener("guildMemberRemove", async (member) => {
    if (isDuplicateEvent("member_leave", `${member.guild.id}:${member.id}`, 30_000)) return;
    recordMemberFlow(member.guild.id, "leave").catch(() => undefined);
    const user = member.user;
    const tag = user?.tag ?? "Unknown User";
    const id = member.id;
    const avatar = user?.displayAvatarURL?.();

    await sendGuildLog(client, member.guild.id, {
      title: "📤 Member Left",
      color: 0xE67E22,
      description: `${tag} (<@${id}>) left the server.`,
      thumbnail: avatar ? { url: avatar } : undefined,
      fields: [
        { name: "Joined At", value: member.joinedAt ? `<t:${Math.floor(member.joinedAt.getTime() / 1000)}:R>` : "Unknown", inline: true },
      ],
    }, "memberLeaves");

    watchlistOnLeave(client, member).catch(err => logger.warn("Watchlist leave error:", err));

    // Goodbye message (off unless turned on in the dashboard). Never pings anyone.
    sendGoodbye(member).catch(err => logger.warn("Goodbye message error:", err));
  }));

  // Guild Join / Discovery
  client.on(Events.GuildCreate, (guild) => {
    logger.info(`joined guild "${guild.name}" (${guild.id}), ${guild.memberCount} members`);
    mongoPendingPurges.cancelLeave(guild.id)
      .then(cancelled => { if (cancelled) logger.info(`Re-added to ${guild.id}; its pending data deletion was cancelled.`); })
      .catch(err => logger.warn(`Could not cancel data deletion for ${guild.id}:`, err));
    // One short, non-pinging "Run /help to get started" (once per server per 30 days; JOIN_WELCOME=off disables).
    sendJoinWelcome(guild)
      .then(r => { if (r !== "sent") logger.debug(`Join welcome skipped in ${guild.id}: ${r}`); })
      .catch(err => logger.warn(`Join welcome failed in ${guild.id}:`, err));
  });

  // Leaving a server drops the per-member activity counters at once and queues
  // everything else for deletion after the grace period (a re-add cancels it).
  client.on(Events.GuildDelete, (guild) => {
    if (!guild.available) return; // an outage, not a removal
    purgeGuildTrustData(guild.id)
      .then(n => logger.info(`Left guild ${guild.id}; removed ${n} activity record(s).`))
      .catch(err => logger.warn(`Trust data cleanup failed for ${guild.id}:`, err));
    mongoPendingPurges.scheduleLeave(guild.id, leavePurgeAt(Date.now()))
      .catch(err => logger.warn(`Could not queue data deletion for ${guild.id}:`, err));
  });
}
