"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.CooldownTracker = exports.DEFAULT_COOLDOWN_MS = void 0;
exports.formatPermissions = formatPermissions;
exports.cooldownMessage = cooldownMessage;
exports.executeCommand = executeCommand;
exports.executeContextMenu = executeContextMenu;
/**
 * Runs a slash command: guild-only, member-permission, bot-permission and
 * cooldown checks first, then the command, then cooldown rollback and timing.
 * Every failure ends in an ephemeral reply so the user never sees
 * "The application did not respond".
 */
const discord_js_1 = require("discord.js");
const errorReport_1 = require("../utils/errorReport");
const logger_1 = require("../utils/logger");
const links_1 = require("../config/links");
const embedStyle_1 = require("../utils/embedStyle");
const missingPermissions_1 = require("../permissions/missingPermissions");
const links_2 = require("../config/links");
const slowGuard_1 = require("./slowGuard");
const PERMISSION_NAMES = {
    [String(discord_js_1.PermissionFlagsBits.Administrator)]: "Administrator",
    [String(discord_js_1.PermissionFlagsBits.BanMembers)]: "Ban Members",
    [String(discord_js_1.PermissionFlagsBits.KickMembers)]: "Kick Members",
    [String(discord_js_1.PermissionFlagsBits.ManageChannels)]: "Manage Channels",
    [String(discord_js_1.PermissionFlagsBits.ManageGuild)]: "Manage Server",
    [String(discord_js_1.PermissionFlagsBits.ManageMessages)]: "Manage Messages",
    [String(discord_js_1.PermissionFlagsBits.ManageRoles)]: "Manage Roles",
    [String(discord_js_1.PermissionFlagsBits.MentionEveryone)]: "Mention @everyone",
    [String(discord_js_1.PermissionFlagsBits.ModerateMembers)]: "Moderate Members (Timeout)",
    [String(discord_js_1.PermissionFlagsBits.MuteMembers)]: "Mute Members",
    [String(discord_js_1.PermissionFlagsBits.SendMessages)]: "Send Messages",
    [String(discord_js_1.PermissionFlagsBits.ViewChannel)]: "View Channel",
    [String(discord_js_1.PermissionFlagsBits.ViewAuditLog)]: "View Audit Log",
    [String(discord_js_1.PermissionFlagsBits.EmbedLinks)]: "Embed Links",
    [String(discord_js_1.PermissionFlagsBits.AttachFiles)]: "Attach Files",
    [String(discord_js_1.PermissionFlagsBits.ReadMessageHistory)]: "Read Message History",
    [String(discord_js_1.PermissionFlagsBits.SendMessagesInThreads)]: "Send Messages in Threads",
    [String(discord_js_1.PermissionFlagsBits.CreatePrivateThreads)]: "Create Private Threads",
    [String(discord_js_1.PermissionFlagsBits.ManageThreads)]: "Manage Threads",
};
/** Human names for permissions, e.g. "Ban Members, Manage Nicknames" (never a raw bit number). */
function formatPermissions(permissions) {
    return permissions
        .flatMap((p) => {
        const known = PERMISSION_NAMES[String(p)];
        if (known)
            return [known];
        try {
            return new discord_js_1.PermissionsBitField(p).toArray().map(embedStyle_1.permissionName);
        }
        catch {
            return [String(p)];
        }
    })
        .join(", ");
}
/** Default per-user cooldown when a command does not set `cooldownMs`. */
exports.DEFAULT_COOLDOWN_MS = 1500;
const COOLDOWN_SWEEP_INTERVAL_MS = 60_000;
/** Per-command, per-user cooldowns: `${command}:${userId}` → time the next use is allowed. */
class CooldownTracker {
    until = new Map();
    lastSweep = 0;
    /** Reserve a use. Returns the seconds left to wait when still cooling down, else null. */
    reserve(key, cooldownMs, now = Date.now()) {
        this.sweep(now);
        const expiresAt = this.until.get(key);
        if (expiresAt !== undefined && now < expiresAt)
            return Math.ceil((expiresAt - now) / 1000);
        // Reserve before running so concurrent interactions cannot all pass the check.
        this.until.set(key, now + cooldownMs);
        return null;
    }
    release(key) {
        this.until.delete(key);
    }
    get size() {
        return this.until.size;
    }
    sweep(now) {
        if (now - this.lastSweep < COOLDOWN_SWEEP_INTERVAL_MS)
            return;
        this.lastSweep = now;
        for (const [key, expiresAt] of this.until) {
            if (expiresAt <= now)
                this.until.delete(key);
        }
    }
}
exports.CooldownTracker = CooldownTracker;
const cooldowns = new CooldownTracker();
async function replyError(interaction, content) {
    if (interaction.replied) {
        await interaction.followUp({ content, flags: discord_js_1.MessageFlags.Ephemeral }).catch(() => undefined);
    }
    else if (interaction.deferred) {
        // editReply keeps whatever visibility deferReply chose; it takes no ephemeral flag.
        await interaction.editReply({ content }).catch(() => undefined);
    }
    else {
        await interaction.reply({ content, flags: discord_js_1.MessageFlags.Ephemeral }).catch(() => undefined);
    }
}
/** How a command is named to the member: "/ban" or "User Info". */
function invocationLabel(interaction) {
    // Context menus report a command type; slash commands (and lightweight test fakes) are treated as "/name".
    const isMenu = typeof interaction.isContextMenuCommand === "function" && interaction.isContextMenuCommand();
    return isMenu ? interaction.commandName : `/${interaction.commandName}`;
}
/** The first failed pre-check as a user-facing message, or null when the command may run. */
function precheck(command, interaction) {
    if (command.guildOnly && !interaction.guildId) {
        return "❌ This command can only be used in a server.";
    }
    if (command.userPermissions?.length) {
        const perms = interaction.memberPermissions;
        if (!perms)
            return "❌ Could not verify your server permissions.";
        const missing = command.userPermissions.filter((p) => !perms.has(p));
        if (missing.length) {
            logger_1.logger.warn(`Permission denied: ${invocationLabel(interaction)} by ${interaction.user.tag} ` +
                `(${interaction.user.id}) in guild ${interaction.guildId ?? "DM"} — missing: ${formatPermissions(missing)}`);
            return (`❌ You are missing the following permission(s): **${formatPermissions(missing)}**. ` +
                "Ask a server admin to add them to one of your roles (Server Settings → Roles), or to allow you in Server Settings → Integrations → Aegis. " +
                `What each one unlocks: ${(0, links_1.docsUrl)("permissions")}`);
        }
    }
    // In DMs there are no server permissions to check (Aegis can always embed there).
    if (command.botPermissions?.length && interaction.inGuild()) {
        // Role-level permissions decide server-wide actions; the channel's (sent with
        // the interaction) decide posting here, where an override can take them away.
        const me = interaction.guild?.members.me ?? null;
        const role = me?.permissions ?? null;
        const channel = interaction.appPermissions ?? null;
        if (!role && !channel)
            return "❌ I couldn't verify my permissions in this server.";
        const gaps = (0, missingPermissions_1.permissionGaps)(command.botPermissions, role, channel);
        if (gaps.length) {
            logger_1.logger.warn(`Bot missing permissions for ${invocationLabel(interaction)} in guild ${interaction.guildId}: ${gaps.map(g => `${g.name} (${g.scope})`).join(", ")}`);
            const steps = (0, missingPermissions_1.missingPermissionSteps)(gaps, {
                roleName: me?.roles?.botRole?.name ?? null,
                channel: interaction.channelId ? `<#${interaction.channelId}>` : null,
                inviteUrl: interaction.guildId ? (0, links_2.guildInviteLink)(interaction.guildId) : null,
            });
            return `❌ ${steps}\nPermissions guide: ${(0, links_1.docsUrl)("permissions")}`;
        }
    }
    return null;
}
/** Cooldown message with the exact time left: "Please wait 4s before using /work again (in 4 seconds)". */
function cooldownMessage(label, waitSeconds, now = Date.now()) {
    const readyAt = Math.floor(now / 1000) + waitSeconds;
    const shown = label.startsWith("/") ? `\`${label}\`` : `**${label}**`;
    return `⌛ Please wait **${waitSeconds}s** before using ${shown} again (<t:${readyAt}:R>).`;
}
async function run(spec, interaction, body) {
    const blocked = precheck(spec, interaction);
    if (blocked) {
        await replyError(interaction, blocked);
        return;
    }
    const label = invocationLabel(interaction);
    const cooldownMs = spec.cooldownMs ?? exports.DEFAULT_COOLDOWN_MS;
    const cooldownKey = `${interaction.commandName}:${interaction.user.id}`;
    if (cooldownMs > 0) {
        const wait = cooldowns.reserve(cooldownKey, cooldownMs);
        if (wait !== null) {
            await replyError(interaction, cooldownMessage(label, wait));
            return;
        }
    }
    const startedAt = Date.now();
    // If the command has not answered in ~2.5s, defer for it so Discord does not
    // show "The application did not respond" while the work continues.
    // Commands that open a modal must not be auto-deferred (Discord rejects showModal after deferReply).
    const stopSlowGuard = spec.noAutoDefer
        ? () => { }
        : (0, slowGuard_1.startSlowCommandGuard)(interaction);
    try {
        await body();
        logger_1.logger.debug(`${label} succeeded in ${Date.now() - startedAt}ms for ${interaction.user.tag}`);
    }
    catch (err) {
        // A failed run does not use up the cooldown.
        cooldowns.release(cooldownKey);
        const errorId = (0, errorReport_1.newErrorId)();
        const report = (0, errorReport_1.describeCommandError)(err, label, errorId);
        const where = `${label} by ${interaction.user.tag} (${interaction.user.id}) in guild ${interaction.guildId ?? "DM"} after ${Date.now() - startedAt}ms`;
        const log = logger_1.logger.child({ errorId, command: label, guildId: interaction.guildId ?? "DM", userId: interaction.user.id });
        if (report.expected)
            log.warn(`[${errorId}] Discord refused ${where}:`, err);
        else
            log.error(`[${errorId}] Unhandled error in ${where}:`, err);
        if (!report.silent)
            await replyError(interaction, report.message);
    }
    finally {
        stopSlowGuard();
    }
}
async function executeCommand(command, interaction) {
    await run(command, interaction, () => command.execute(interaction));
}
/** Runs a right-click (Apps) command with the same checks, cooldowns and error reporting as slash commands. */
async function executeContextMenu(menu, interaction) {
    await run(menu, interaction, () => menu.execute(interaction));
}
