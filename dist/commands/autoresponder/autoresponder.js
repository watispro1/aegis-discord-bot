"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.command = exports.RESPONSE_PLACEHOLDERS = exports.MAX_AUTORESPONDERS = exports.LIST_LIMIT = exports.MAX_RESPONSE_LENGTH = exports.MAX_TRIGGER_LENGTH = void 0;
exports.validateTrigger = validateTrigger;
exports.responderChoice = responderChoice;
exports.formatResponderList = formatResponderList;
exports.resolveResponder = resolveResponder;
exports.unknownPlaceholders = unknownPlaceholders;
exports.responderLines = responderLines;
const discord_js_1 = require("discord.js");
const autoResponderService_1 = require("../../services/autoResponderService");
const configuration_1 = require("../../services/configuration");
const autocomplete_1 = require("../../utils/autocomplete");
const confirmation_1 = require("../../utils/confirmation");
const listPager_1 = require("../../utils/listPager");
const setupKit_1 = require("../config/kit/setupKit");
const premium_1 = require("../../services/premium");
const premium_2 = require("../../config/premium");
const premiumLimits_1 = require("../../services/premiumLimits");
exports.MAX_TRIGGER_LENGTH = 100;
/** Discord's message limit; a longer response could never be sent. */
exports.MAX_RESPONSE_LENGTH = 2000;
/** Lines shown by /autoresponder list before "and N more", to stay inside one embed. */
exports.LIST_LIMIT = 20;
/** Most autoresponders one server keeps (the dashboard uses the same cap). */
exports.MAX_AUTORESPONDERS = premium_2.PREMIUM_LIMITS.autoresponders.free;
const MATCH_LABELS = { contains: "contains", exact: "exact", startsWith: "starts with" };
/** Why a new trigger is rejected, or null when it is fine. Matching is case-insensitive. */
function validateTrigger(trigger, matchType, existing, max = exports.MAX_AUTORESPONDERS) {
    const t = trigger.trim().toLowerCase();
    if (!t)
        return "❌ The trigger can't be empty.";
    if (existing.length >= max)
        return `❌ This server already has ${max} autoresponders, the most Aegis keeps. Remove one first.${(0, premiumLimits_1.premiumUpsell)("autoresponders", max)}`;
    if (t.length > exports.MAX_TRIGGER_LENGTH)
        return `❌ Keep the trigger under ${exports.MAX_TRIGGER_LENGTH} characters.`;
    if (existing.some(ar => ar.trigger.toLowerCase() === t && ar.matchType === matchType)) {
        return `❌ There is already a \`${MATCH_LABELS[matchType] ?? matchType}\` autoresponder for \`${t}\`. Remove it first or pick another trigger.`;
    }
    return null;
}
/** Autocomplete entry: shows the trigger and match type, sends the ID. */
function responderChoice(ar) {
    return {
        name: `"${ar.trigger}" (${MATCH_LABELS[ar.matchType] ?? ar.matchType}) → ${ar.response}`,
        value: ar.id,
        keywords: ar.response,
    };
}
/** The list embed body, capped so it never exceeds Discord's 4096-character description. */
function formatResponderList(list) {
    const lines = list.slice(0, exports.LIST_LIMIT).map(ar => `• \`${ar.trigger.slice(0, 60)}\` (${MATCH_LABELS[ar.matchType] ?? ar.matchType})${ar.enabled === false ? " · **off**" : ""} · ID \`${ar.id}\`\n  ${ar.response.replace(/\s+/g, " ").slice(0, 80)}`);
    if (list.length > exports.LIST_LIMIT)
        lines.push(`…and ${list.length - exports.LIST_LIMIT} more. Type in the \`id\` option of \`/autoresponder remove\` to search them all.`);
    return lines.join("\n\n").slice(0, 4000);
}
/**
 * The responder an `id` option points at: its ID (what autocomplete sends),
 * or, when someone typed instead of picking, a trigger that matches exactly one
 * responder (case-insensitive). Pure.
 */
function resolveResponder(list, input) {
    const raw = input.trim();
    const byId = list.find(ar => ar.id === raw);
    if (byId)
        return byId;
    const byTrigger = list.filter(ar => ar.trigger.toLowerCase() === raw.toLowerCase());
    return byTrigger.length === 1 ? byTrigger[0] : null;
}
/** Placeholders Aegis fills in a response; anything else in braces is sent as typed. */
exports.RESPONSE_PLACEHOLDERS = ["{user}", "{username}", "{tag}", "{user_id}", "{server}", "{server_id}", "{channel}", "{channel_id}", "{member_count}"];
/** `{things}` in a response Aegis won't replace (typos like `{username}`). Pure. */
function unknownPlaceholders(response) {
    return [...new Set((response.match(/\{[A-Za-z_]+\}/g) ?? []).filter(p => !exports.RESPONSE_PLACEHOLDERS.includes(p)))];
}
/** One paged-list entry per responder. Pure. */
function responderLines(list) {
    return list.map(ar => `• \`${ar.trigger.slice(0, 60)}\` (${MATCH_LABELS[ar.matchType] ?? ar.matchType})${ar.enabled === false ? " · **off**" : ""} · ID \`${ar.id}\`\n  ${ar.response.replace(/\s+/g, " ").slice(0, 80)}`);
}
const NOT_FOUND = (id) => `❌ No autoresponder \`${id.slice(0, 60)}\` in this server. Start typing in the \`id\` option to pick one, or run \`/autoresponder list\`.`;
exports.command = {
    data: new discord_js_1.SlashCommandBuilder()
        .setName("autoresponder")
        .setDescription("Automatic replies: Aegis answers messages that match a trigger.")
        .setDMPermission(false)
        .setDefaultMemberPermissions(discord_js_1.PermissionFlagsBits.ManageGuild)
        .addSubcommand(sub => sub
        .setName("add")
        .setDescription("Add an automatic reply to a trigger word or phrase.")
        .addStringOption(opt => opt.setName("trigger").setDescription("Word or phrase that triggers the reply (not case-sensitive)").setRequired(true).setMaxLength(exports.MAX_TRIGGER_LENGTH))
        .addStringOption(opt => opt.setName("response").setDescription("Reply text; can use {user} {username} {server} {channel} {member_count}").setRequired(true).setMaxLength(exports.MAX_RESPONSE_LENGTH))
        .addStringOption(opt => opt
        .setName("match_type")
        .setDescription("How the trigger must match (default: message contains it)")
        .setRequired(false)
        .addChoices({ name: "Contains Keyword", value: "contains" }, { name: "Exact Match", value: "exact" }, { name: "Starts With", value: "startsWith" })))
        .addSubcommand(sub => sub
        .setName("create")
        .setDescription("Add an automatic reply (same as /autoresponder add).")
        .addStringOption(opt => opt.setName("trigger").setDescription("Word or phrase that triggers the reply (not case-sensitive)").setRequired(true).setMaxLength(exports.MAX_TRIGGER_LENGTH))
        .addStringOption(opt => opt.setName("response").setDescription("Reply text; can use {user} {username} {server} {channel} {member_count}").setRequired(true).setMaxLength(exports.MAX_RESPONSE_LENGTH))
        .addStringOption(opt => opt
        .setName("match_type")
        .setDescription("How the trigger must match (default: message contains it)")
        .setRequired(false)
        .addChoices({ name: "Contains Keyword", value: "contains" }, { name: "Exact Match", value: "exact" }, { name: "Starts With", value: "startsWith" })))
        .addSubcommand(sub => sub
        .setName("remove")
        .setDescription("Delete an automatic reply (asks to confirm).")
        .addStringOption(opt => opt.setName("id").setMaxLength(100).setDescription("Autoresponder; start typing its trigger to pick it").setRequired(true).setAutocomplete(true)))
        .addSubcommand(sub => sub
        .setName("delete")
        .setDescription("Delete an automatic reply (same as /autoresponder remove).")
        .addStringOption(opt => opt.setName("id").setMaxLength(100).setDescription("Autoresponder; start typing its trigger to pick it").setRequired(true).setAutocomplete(true)))
        .addSubcommand(sub => sub
        .setName("toggle")
        .setDescription("Turn one auto-responder on or off without deleting it.")
        .addStringOption(opt => opt.setName("id").setMaxLength(100).setDescription("Autoresponder; start typing its trigger to pick it").setRequired(true).setAutocomplete(true))
        .addBooleanOption(opt => opt.setName("enabled").setDescription("On or off (default: flip the current state)").setRequired(false)))
        .addSubcommand(sub => sub
        .setName("list")
        .setDescription("List every automatic reply, a page at a time (only you see it).")),
    category: "autoresponder",
    guildOnly: true,
    async autocomplete(interaction) {
        // Autocomplete is not permission-checked by the executor; only managers may browse IDs.
        if (!interaction.guildId || !interaction.memberPermissions?.has(discord_js_1.PermissionFlagsBits.ManageGuild)) {
            await interaction.respond([]);
            return;
        }
        const focused = interaction.options.getFocused(true);
        if (focused.name !== "id") {
            await interaction.respond([]);
            return;
        }
        const list = await (0, autoResponderService_1.getAutoResponders)(interaction.guildId);
        await interaction.respond((0, autocomplete_1.rankChoices)(list.map(responderChoice), String(focused.value)));
    },
    async execute(interaction) {
        if (!interaction.guild)
            return;
        const subcommand = interaction.options.getSubcommand();
        if (subcommand === "add" || subcommand === "create") {
            if (!interaction.memberPermissions?.has(discord_js_1.PermissionFlagsBits.ManageGuild)) {
                await interaction.reply({ content: "❌ You need `Manage Server` permission to add autoresponders.", flags: discord_js_1.MessageFlags.Ephemeral });
                return;
            }
            const trigger = interaction.options.getString("trigger", true);
            const response = interaction.options.getString("response", true);
            const matchType = (interaction.options.getString("match_type") || "contains");
            if (!response.trim()) {
                await interaction.reply({ content: "❌ The response can't be empty.", flags: discord_js_1.MessageFlags.Ephemeral });
                return;
            }
            const existing = await (0, autoResponderService_1.getAutoResponders)(interaction.guild.id);
            const max = await (0, premium_1.premiumLimit)(interaction.guild.id, "autoresponders");
            const problem = validateTrigger(trigger, matchType, existing, max);
            if (problem) {
                await interaction.reply({ content: problem, flags: discord_js_1.MessageFlags.Ephemeral });
                return;
            }
            const ar = await (0, autoResponderService_1.addAutoResponder)({
                guildId: interaction.guild.id,
                trigger,
                response,
                matchType,
                createdBy: interaction.user.id,
            });
            if (ar) {
                const unknown = unknownPlaceholders(response);
                const serverOff = (await (0, configuration_1.getGuildConfig)(interaction.guild.id)).autorespondersEnabled === false;
                const notes = [
                    unknown.length ? `⚠️ ${unknown.map(p => `\`${p}\``).join(", ")} isn't a placeholder Aegis fills in (see the \`response\` option for the list), so it will be sent as typed.` : "",
                    serverOff ? "⚠️ Autoresponders are switched off for the whole server; turn them back on from the dashboard." : "",
                ].filter(Boolean);
                await interaction.reply({
                    content: [`✅ Autoresponder created. Aegis now replies when a message ${matchType === "exact" ? "is exactly" : matchType === "startsWith" ? "starts with" : "contains"} \`${ar.trigger}\`.`,
                        `**ID:** \`${ar.id}\` · ${existing.length + 1} of ${max} used`, ...notes].join("\n"),
                    components: [(0, setupKit_1.dashboardRow)(interaction.guild.id, "autoresponders")],
                    flags: discord_js_1.MessageFlags.Ephemeral,
                    allowedMentions: { parse: [] },
                });
            }
            else {
                await interaction.reply({ content: "❌ Failed to create autoresponder.", flags: discord_js_1.MessageFlags.Ephemeral });
            }
            return;
        }
        if (subcommand === "remove" || subcommand === "delete") {
            if (!interaction.memberPermissions?.has(discord_js_1.PermissionFlagsBits.ManageGuild)) {
                await interaction.reply({ content: "❌ You need `Manage Server` permission to remove autoresponders.", flags: discord_js_1.MessageFlags.Ephemeral });
                return;
            }
            const id = interaction.options.getString("id", true);
            const target = resolveResponder(await (0, autoResponderService_1.getAutoResponders)(interaction.guild.id), id);
            if (!target) {
                await interaction.reply({ content: NOT_FOUND(id), flags: discord_js_1.MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
                return;
            }
            await interaction.deferReply({ flags: discord_js_1.MessageFlags.Ephemeral });
            const answer = await (0, confirmation_1.requestConfirmation)(interaction, {
                content: `🗑️ Delete the autoresponder for \`${target.trigger.slice(0, 60)}\`?\n> ${target.response.replace(/\s+/g, " ").slice(0, 200)}`,
                confirmLabel: "Delete autoresponder",
            });
            if (answer !== "confirmed")
                return;
            const deleted = await (0, autoResponderService_1.removeAutoResponder)(interaction.guild.id, target.id);
            await interaction.editReply({
                content: deleted ? `✅ Removed the autoresponder for \`${target.trigger.slice(0, 60)}\`.` : "❌ It was already removed.",
                components: deleted ? [(0, setupKit_1.dashboardRow)(interaction.guild.id, "autoresponders")] : [],
                allowedMentions: { parse: [] },
            });
            return;
        }
        if (subcommand === "toggle") {
            if (!interaction.memberPermissions?.has(discord_js_1.PermissionFlagsBits.ManageGuild)) {
                await interaction.reply({ content: "❌ You need `Manage Server` permission to change autoresponders.", flags: discord_js_1.MessageFlags.Ephemeral });
                return;
            }
            const current = resolveResponder(await (0, autoResponderService_1.getAutoResponders)(interaction.guild.id), interaction.options.getString("id", true));
            if (!current) {
                await interaction.reply({ content: NOT_FOUND(interaction.options.getString("id", true)), flags: discord_js_1.MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
                return;
            }
            const id = current.id;
            const enabled = interaction.options.getBoolean("enabled") ?? current.enabled === false;
            const saved = await (0, autoResponderService_1.setAutoResponderEnabled)(interaction.guild.id, id, enabled).catch(() => false);
            if (!saved) {
                // The update failed or the responder was removed after the read above: say so instead of claiming success.
                await interaction.reply({ content: `❌ Couldn't change autoresponder \`${current.trigger.slice(0, 60)}\`. It may have just been removed; run \`/autoresponder list\` and try again.`, flags: discord_js_1.MessageFlags.Ephemeral });
                return;
            }
            const serverOff = (await (0, configuration_1.getGuildConfig)(interaction.guild.id)).autorespondersEnabled === false;
            await interaction.reply({
                content: `✅ Autoresponder for \`${current.trigger.slice(0, 60)}\` is now **${enabled ? "on" : "off"}**.` +
                    (enabled && serverOff ? "\n⚠️ Autoresponders are switched off for the whole server; turn them back on from the dashboard's Autoresponders page." : ""),
                flags: discord_js_1.MessageFlags.Ephemeral,
            });
            return;
        }
        if (subcommand === "list") {
            if (!interaction.memberPermissions?.has(discord_js_1.PermissionFlagsBits.ManageGuild)) {
                await interaction.reply({ content: "❌ You need `Manage Server` permission to list autoresponders.", flags: discord_js_1.MessageFlags.Ephemeral });
                return;
            }
            const list = await (0, autoResponderService_1.getAutoResponders)(interaction.guild.id);
            if (list.length === 0) {
                await interaction.reply({ content: "ℹ️ No custom autoresponders configured for this server.", flags: discord_js_1.MessageFlags.Ephemeral });
                return;
            }
            const serverOff = (await (0, configuration_1.getGuildConfig)(interaction.guild.id)).autorespondersEnabled === false;
            await (0, listPager_1.replyPagedList)(interaction, {
                title: "🤖 Server Autoresponders",
                lines: responderLines(list),
                perPage: 10,
                color: 0x34495E,
                ephemeral: true,
                note: `${list.length} of ${await (0, premium_1.premiumLimit)(interaction.guild.id, "autoresponders")} autoresponder(s)${serverOff ? " · switched off server-wide" : ""}`,
            });
            return;
        }
    },
};
exports.default = exports.command;
