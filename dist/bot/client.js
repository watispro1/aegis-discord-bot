"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createClient = createClient;
exports.setupEvents = setupEvents;
const trustService_1 = require("../services/trustService");
const departures_1 = require("../services/guildData/departures");
const discord_js_1 = require("discord.js");
require("../types/augmentation"); // Ensure augmentation is loaded
const logger_1 = require("../utils/logger");
const loader_1 = require("../commands/loader");
const executor_1 = require("../commands/executor");
const contextMenus_1 = require("../commands/contextMenus");
const logging_1 = require("../services/logging");
const automodExecution_1 = require("../services/automodExecution");
const autoResponderService_1 = require("../services/autoResponderService");
const embedSpec_1 = require("../services/embedSpec");
const configuration_1 = require("../services/configuration");
const verificationService_1 = require("../services/verificationService");
const interactions_1 = require("./interactions");
const expired_1 = require("./interactions/expired");
const starboard_1 = require("./events/starboard");
const serverLogs_1 = require("./events/serverLogs");
const watchlistService_1 = require("../services/watchlistService");
const memberActivity_1 = require("../services/memberActivity");
const ticketActivity_1 = require("../services/ticketActivity");
const channels_1 = require("../utils/channels");
const mentions_1 = require("./mentions");
const eventFilters_1 = require("./eventFilters");
const safeText_1 = require("../utils/safeText");
const deletedMessages_1 = require("../services/deletedMessages");
const incidentDiscord_1 = require("../services/incidentDiscord");
const memberFlow_1 = require("../services/memberFlow");
const modmailService_1 = require("../services/modmailService");
const digestService_1 = require("../services/digestService");
const memberGreetings_1 = require("../services/memberGreetings");
const entryPoint_1 = require("../services/entryPoint");
const softFail_1 = require("../utils/softFail");
const clientDiagnostics_1 = require("./clientDiagnostics");
const memberJoinLog_1 = require("./events/memberJoinLog");
const discordEntitlements_1 = require("../services/discordEntitlements");
/** Discord expects a presence update at least this often. */
const PRESENCE_REFRESH_MS = 5 * 60 * 1000;
function createClient() {
    const client = new discord_js_1.Client({
        intents: [
            discord_js_1.GatewayIntentBits.Guilds,
            discord_js_1.GatewayIntentBits.GuildMessages,
            discord_js_1.GatewayIntentBits.GuildMembers,
            discord_js_1.GatewayIntentBits.MessageContent,
            // Required for user.setPresence() to have any effect. Discord silently
            // drops presence updates from a connection missing this intent.
            discord_js_1.GatewayIntentBits.GuildPresences,
            discord_js_1.GatewayIntentBits.GuildVoiceStates,
            // Starboard: without this intent Discord never sends reaction events.
            discord_js_1.GatewayIntentBits.GuildMessageReactions,
            // ModMail: members DM Aegis. Not privileged; DM channels arrive as partials (Partials.Channel below).
            discord_js_1.GatewayIntentBits.DirectMessages,
        ],
        // Message, Channel and Reaction partials deliver reactions on messages that
        // are not in the cache (anything sent before the bot last started).
        partials: [discord_js_1.Partials.Message, discord_js_1.Partials.Channel, discord_js_1.Partials.Reaction, discord_js_1.Partials.GuildMember],
        // Safe default for every message, reply and webhook: user mentions ping,
        // but @everyone, @here and role mentions inside user-supplied text never do.
        // Features that are meant to ping a role or everyone opt in per message.
        allowedMentions: mentions_1.DEFAULT_ALLOWED_MENTIONS,
        // Emit a warning every 500 invalid (401/403/429) requests: Discord bans the
        // IP for an hour at 10,000 in ten minutes. Logged by clientDiagnostics.
        rest: { invalidRequestWarningInterval: 500 },
    });
    // Attach commands collection to client for easy access
    client.commands = new discord_js_1.Collection();
    for (const [name, command] of loader_1.commands) {
        client.commands.set(name, command);
    }
    return client;
}
function setupEvents(client) {
    (0, clientDiagnostics_1.registerClientDiagnostics)(client);
    (0, starboard_1.registerStarboardEvents)(client);
    (0, serverLogs_1.registerServerLogs)(client);
    (0, discordEntitlements_1.registerDiscordEntitlementEvents)(client);
    // Ready
    client.once(discord_js_1.Events.ClientReady, (c) => {
        logger_1.logger.info(`logged in as ${c.user.tag} (${c.user.id})`);
        logger_1.logger.info(`in ${c.guilds.cache.size} guild(s)`);
        applyPresence(c);
        (0, watchlistService_1.startWatchlistSync)();
        (0, discordEntitlements_1.syncDiscordEntitlements)(c).catch(err => logger_1.logger.warn("Discord Entitlements sync failed:", err));
        // Restores incidents that ended while the bot was down and resumes expiry checks.
        (0, incidentDiscord_1.incidentService)(c).boot().catch(err => logger_1.logger.error("Incident Mode boot failed:", err));
        // After the scheduler has restored saved tasks, recreate any weekly digest task that went missing.
        setTimeout(() => {
            (0, digestService_1.reconcileDigestTasks)(c).then(n => { if (n)
                logger_1.logger.info(`Staff digest: rescheduled ${n} guild(s).`); })
                .catch(err => logger_1.logger.warn("Staff digest reconcile failed:", err));
        }, 30_000).unref?.();
    });
    // Discord drops a presence that is not refreshed, so re-send it periodically.
    // Without this the activity silently reverts to "Playing something" defaults.
    const presenceInterval = setInterval(() => {
        if (client.isReady())
            applyPresence(client);
    }, PRESENCE_REFRESH_MS);
    presenceInterval.unref?.();
    // Presence
    function applyPresence(c) {
        if (!c.user)
            return;
        const guildCount = c.guilds.cache.size;
        const userCount = c.guilds.cache.reduce((acc, g) => acc + (g.memberCount ?? 0), 0);
        try {
            c.user.setPresence({
                activities: [
                    {
                        name: guildCount === 1 ? "1 server" : `${guildCount} servers`,
                        type: discord_js_1.ActivityType.Watching,
                    },
                    {
                        name: userCount > 0 ? `${userCount.toLocaleString()} members` : "over your server",
                        type: discord_js_1.ActivityType.Listening,
                    },
                ],
                status: discord_js_1.PresenceUpdateStatus.Online,
            });
        }
        catch (err) {
            logger_1.logger.warn("Could not set presence:", err);
        }
    }
    // Interaction Deduplication Cache (60s sliding window)
    const processedInteractions = new Map();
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
    client.on(discord_js_1.Events.InteractionCreate, async (interaction) => {
        // Gateway retransmission guard
        if (processedInteractions.has(interaction.id)) {
            logger_1.logger.debug(`Ignoring duplicate interaction delivery: ${interaction.id}`);
            return;
        }
        processedInteractions.set(interaction.id, Date.now());
        if (interaction.isAutocomplete()) {
            const command = client.commands.get(interaction.commandName);
            if (!command?.autocomplete)
                return;
            try {
                await command.autocomplete(interaction);
            }
            catch (error) {
                logger_1.logger.warn(`Autocomplete failed for /${interaction.commandName}:`, error);
            }
        }
        else if (interaction.isChatInputCommand()) {
            const command = client.commands.get(interaction.commandName);
            if (!command) {
                logger_1.logger.warn(`Unknown command: ${interaction.commandName}`);
                return;
            }
            await (0, executor_1.executeCommand)(command, interaction);
        }
        else if (interaction.isContextMenuCommand()) {
            await (0, contextMenus_1.dispatchContextMenu)(interaction);
        }
        else if (interaction.isButton() || interaction.isAnySelectMenu() || interaction.isModalSubmit()) {
            const handled = await interactions_1.componentRouter.dispatch(interaction);
            // Unknown IDs may belong to a command's own collector; give it a moment,
            // then tell the member how to get fresh buttons instead of "Interaction failed".
            if (!handled)
                await (0, expired_1.answerExpiredComponent)(interaction);
        }
    });
    // Automod & Autoresponder (new messages)
    client.on(discord_js_1.Events.MessageCreate, async (message) => {
        if (message.author.bot || (0, deletedMessages_1.isDuplicateEvent)("msg_create", message.id))
            return;
        if (!message.guildId) {
            // ModMail: a DM to Aegis. Errors never reach the member as a crash.
            await (0, modmailService_1.handleModmailDM)(client, message).catch(err => logger_1.logger.warn("ModMail DM error:", err));
            return;
        }
        // ModMail: a staff message in a ticket thread starting with the relay prefix.
        if (message.channel.isThread()) {
            await (0, modmailService_1.relayPrefixedStaffMessage)(client, message).catch(err => logger_1.logger.warn("ModMail relay error:", err));
        }
        // Activity, ticket and Ghost Watch bookkeeping run for every message.
        // Track message count / last active (debounced, no content) & first message of the day
        const isFirstToday = await (0, memberActivity_1.recordMemberMessage)(message.guildId, message.author.id).catch(() => false);
        // Ticket inactivity clock: at most one write per channel per minute.
        (0, ticketActivity_1.touchTicketActivity)(message.guildId, message.channelId);
        (0, watchlistService_1.watchlistOnMessage)(client, message, isFirstToday).catch(err => logger_1.logger.warn("Watchlist message error:", err));
        // Automod has to run before the autoresponder, which returns early on a
        // trigger match; otherwise a blocked word next to a trigger gets through.
        const removed = await (0, automodExecution_1.processAutomod)(client, message).catch(err => {
            logger_1.logger.error("Automod error (create):", err);
            return false;
        });
        if (removed)
            return;
        // A bare @mention or a typed help phrase gets the help card (and skips autoresponders).
        if (await (0, entryPoint_1.handleGuildEntryHelp)(client, message).catch(err => { logger_1.logger.warn("Entry help error:", err); return false; }))
            return;
        await (0, autoResponderService_1.processAutoResponders)(message).catch(err => {
            logger_1.logger.error("Autoresponder error:", err);
            return false;
        });
    });
    // Automod (edited messages)
    client.on(discord_js_1.Events.MessageUpdate, async (oldMessage, newMessage) => {
        if (!newMessage.guildId)
            return;
        // Discord also sends an update when it attaches a link preview or the
        // message is pinned. Only a real content change counts as an edit; before
        // this, a link preview re-ran automod and sent a Ghost Watch "edited" alert.
        if (!(0, eventFilters_1.isContentEdit)(oldMessage, newMessage))
            return;
        const editKey = `${newMessage.id}:${newMessage.editedTimestamp ?? ""}:${newMessage.content ?? ""}`;
        if ((0, deletedMessages_1.isDuplicateEvent)("msg_edit_automod", editKey))
            return;
        // Fetch partial to get full content
        const msg = newMessage.partial ? await newMessage.fetch().catch(() => null) : newMessage;
        if (!msg || msg.author?.bot)
            return;
        (0, watchlistService_1.watchlistOnMessageEdit)(client, msg).catch(err => logger_1.logger.warn("Watchlist edit error:", err));
        await (0, automodExecution_1.processAutomodEdit)(client, msg).catch(err => logger_1.logger.error("Automod error (update):", err));
    });
    // Message Delete Logging
    client.on(discord_js_1.Events.MessageDelete, async (message) => {
        if (!message.guildId || message.author?.bot)
            return;
        if (!(0, deletedMessages_1.shouldLogMessageDelete)(message.id))
            return;
        if (message.author) {
            (0, watchlistService_1.watchlistOnMessageDelete)(client, message).catch(err => logger_1.logger.warn("Watchlist delete error:", err));
        }
        await (0, logging_1.sendGuildLog)(client, message.guildId, {
            title: "🗑️ Message Deleted",
            color: 0xE74C3C,
            description: [
                `**Author:** ${message.author ? `${message.author.tag} (<@${message.author.id}>)` : "Unknown (message was not cached)"}`,
                `**Channel:** <#${message.channelId}>`,
                message.content ? `\n**Content:**\n${(0, safeText_1.codeBlock)(message.content, 920)}` : "",
            ].join("\n"),
        }, "messageDeletes");
    });
    // Member Join
    client.on(discord_js_1.Events.GuildMemberAdd, async (member) => {
        if ((0, deletedMessages_1.isDuplicateEvent)("member_join", `${member.guild.id}:${member.id}`, 30_000))
            return;
        (0, memberFlow_1.recordMemberFlow)(member.guild.id, "join").catch(() => undefined);
        // Incident Mode first: a gated join gets no welcome or auto-role, and the
        // join counts toward the optional join-burst auto-trigger.
        const gate = await (0, incidentDiscord_1.incidentService)(client).onMemberJoin(member.guild.id, {
            userId: member.id,
            tag: member.user?.tag ?? member.id,
            isBot: member.user?.bot === true,
            createdAt: member.user?.createdAt ?? new Date(),
            actionable: (0, incidentDiscord_1.joinActionable)(member, "timeout") || (0, incidentDiscord_1.joinActionable)(member, "kick"),
        }).catch((err) => {
            logger_1.logger.warn(`Incident join check failed in ${member.guild.id}:`, err);
            return { act: "none", why: "error" };
        });
        // Join log with alt-account and returning-member hints (see services/joinRisk.ts).
        await (0, memberJoinLog_1.logMemberJoin)(client, member).catch(err => logger_1.logger.warn(`Join log failed in ${member.guild.id}:`, err));
        (0, watchlistService_1.watchlistOnJoin)(client, member).catch(err => logger_1.logger.warn("Watchlist join error:", err));
        if (gate.act !== "none")
            return;
        // Opt-in Trust Score low-trust role (off unless configured with /trust config).
        (0, trustService_1.applyLowTrustRole)(member).catch(err => logger_1.logger.warn(`Low-trust role check failed in ${member.guild.id}:`, err));
        // Welcome and auto-role. A failed settings read skips only these, not the verification auto-kick below.
        const config = await (0, configuration_1.getGuildConfig)(member.guild.id).catch((err) => { logger_1.logger.warn(`Welcome skipped in ${member.guild.id}: settings unavailable`, err); return null; });
        // Members still behind Discord's membership screening get the role once they pass it (see GuildMemberUpdate).
        if (config?.welcomeRoleId && !member.pending)
            await (0, memberGreetings_1.assignWelcomeRole)(member, config.welcomeRoleId);
        if (config?.welcomeEnabled && config.welcomeChannelId) {
            let channel = member.guild.channels.cache.get(config.welcomeChannelId);
            if (!channel) {
                channel = (await member.guild.channels.fetch(config.welcomeChannelId).catch(() => null)) ?? undefined;
            }
            if (channel && (0, channels_1.isObfuscatedChannel)(channel)) {
                logger_1.logger.warn(`Welcome channel ${config.welcomeChannelId} in ${member.guild.id} is hidden from Aegis (no View Channel); skipping the welcome message.`);
            }
            else if (channel) {
                const values = { user: `<@${member.user.id}>`, username: member.user.username, server: member.guild.name, memberCount: member.guild.memberCount };
                const content = (0, embedSpec_1.renderTemplate)(config.welcomeMessage, values).slice(0, 2000);
                const embeds = config.welcomeEmbed ? [(0, embedSpec_1.buildEmbedFromSpec)(config.welcomeEmbed, values)] : [];
                // Only the joining member may be pinged by a welcome; never roles or @everyone.
                await channel.send({ content: content || undefined, embeds, allowedMentions: { users: [member.user.id] } }).catch((0, softFail_1.softFail)(`Welcome message in guild ${member.guild.id}`));
            }
        }
        // Unverified auto-kick is persisted through the scheduler so it survives restarts.
        await (0, verificationService_1.scheduleUnverifiedKick)(client, member).catch(err => logger_1.logger.warn(`Failed to schedule verification auto-kick for ${member.id} in ${member.guild.id}:`, err));
    });
    // Member Update (role changes for Ghost Watch)
    client.on(discord_js_1.Events.GuildMemberUpdate, async (oldMember, newMember) => {
        await (0, memberGreetings_1.assignWelcomeRoleAfterScreening)(oldMember, newMember).catch(err => logger_1.logger.warn(`Welcome role after screening failed in ${newMember.guild.id}:`, err));
        (0, watchlistService_1.watchlistOnRoleChange)(client, oldMember, newMember).catch(err => logger_1.logger.warn("Watchlist roleChange error:", err));
    });
    // Voice State Update (voice joins for Ghost Watch)
    client.on(discord_js_1.Events.VoiceStateUpdate, async (oldState, newState) => {
        if (newState.member?.user.bot)
            return;
        if (!oldState.channelId && newState.channelId) {
            (0, watchlistService_1.watchlistOnVoiceJoin)(client, newState).catch(err => logger_1.logger.warn("Watchlist voice join error:", err));
        }
    });
    // Member Leave
    client.on(discord_js_1.Events.GuildMemberRemove, async (member) => {
        if ((0, deletedMessages_1.isDuplicateEvent)("member_leave", `${member.guild.id}:${member.id}`, 30_000))
            return;
        (0, memberFlow_1.recordMemberFlow)(member.guild.id, "leave").catch(() => undefined);
        const user = member.user;
        const tag = user?.tag ?? "Unknown User";
        const id = member.id;
        const avatar = user?.displayAvatarURL?.();
        await (0, logging_1.sendGuildLog)(client, member.guild.id, {
            title: "📤 Member Left",
            color: 0xE67E22,
            description: `${tag} (<@${id}>) left the server.`,
            thumbnail: avatar ? { url: avatar } : undefined,
            fields: [
                { name: "Joined At", value: member.joinedAt ? `<t:${Math.floor(member.joinedAt.getTime() / 1000)}:R>` : "Unknown", inline: true },
            ],
        }, "memberLeaves");
        (0, watchlistService_1.watchlistOnLeave)(client, member).catch(err => logger_1.logger.warn("Watchlist leave error:", err));
        // Goodbye message (off unless turned on in the dashboard). Never pings anyone.
        (0, memberGreetings_1.sendGoodbye)(member).catch(err => logger_1.logger.warn("Goodbye message error:", err));
    });
    // Guild Join / Discovery
    client.on(discord_js_1.Events.GuildCreate, (guild) => {
        logger_1.logger.info(`joined guild "${guild.name}" (${guild.id}), ${guild.memberCount} members`);
        departures_1.mongoPendingPurges.cancelLeave(guild.id)
            .then(cancelled => { if (cancelled)
            logger_1.logger.info(`Re-added to ${guild.id}; its pending data deletion was cancelled.`); })
            .catch(err => logger_1.logger.warn(`Could not cancel data deletion for ${guild.id}:`, err));
        // One short, non-pinging "Run /help to get started" (once per server per 30 days; JOIN_WELCOME=off disables).
        (0, entryPoint_1.sendJoinWelcome)(guild)
            .then(r => { if (r !== "sent")
            logger_1.logger.debug(`Join welcome skipped in ${guild.id}: ${r}`); })
            .catch(err => logger_1.logger.warn(`Join welcome failed in ${guild.id}:`, err));
    });
    // Leaving a server drops the per-member activity counters at once and queues
    // everything else for deletion after the grace period (a re-add cancels it).
    client.on(discord_js_1.Events.GuildDelete, (guild) => {
        if (!guild.available)
            return; // an outage, not a removal
        (0, trustService_1.purgeGuildTrustData)(guild.id)
            .then(n => logger_1.logger.info(`Left guild ${guild.id}; removed ${n} activity record(s).`))
            .catch(err => logger_1.logger.warn(`Trust data cleanup failed for ${guild.id}:`, err));
        departures_1.mongoPendingPurges.scheduleLeave(guild.id, (0, departures_1.leavePurgeAt)(Date.now()))
            .catch(err => logger_1.logger.warn(`Could not queue data deletion for ${guild.id}:`, err));
    });
}
