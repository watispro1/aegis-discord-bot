"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.outcomeText = outcomeText;
exports.handleDiscordAutomod = handleDiscordAutomod;
exports.nativeOfferRow = nativeOfferRow;
exports.awaitNativeOffer = awaitNativeOffer;
/**
 * /automod discord setup|status|sync|remove: Discord-native AutoMod rules that
 * Aegis creates and keeps in sync with its own automod settings. They run
 * inside Discord, so they keep working while Aegis is offline.
 *
 * The /automod command already requires Manage Server from the member; Aegis
 * itself needs Manage Server too (Discord's Auto Moderation API). The invite
 * asks for it since 3.16.0; servers that added Aegis earlier may not have it,
 * so each subcommand says how to grant it.
 */
const discord_js_1 = require("discord.js");
const confirmation_1 = require("../../../utils/confirmation");
const service_1 = require("../../../services/discordAutomod/service");
const discordApi_1 = require("../../../services/discordAutomod/discordApi");
const status_1 = require("../../../services/discordAutomod/status");
const store_1 = require("../../../services/discordAutomod/store");
const sync_1 = require("../../../services/discordAutomod/sync");
const setupKit_1 = require("../../config/kit/setupKit");
const PAGE = "settings/automod";
const OFFLINE_NOTE = "These rules run inside Discord, so they keep working even when Aegis is offline.";
/** The reply text for a finished run. Pure. */
function outcomeText(outcome, verb) {
    if (!outcome.result)
        return `❌ ${outcome.message ?? "Nothing was changed."}`;
    const r = outcome.result;
    const total = Object.keys(r.ruleIds).length;
    const head = outcome.ok
        ? `✅ Discord AutoMod ${verb}. Aegis now has **${total}** rule${total === 1 ? "" : "s"} here.`
        : `⚠️ Discord AutoMod ${verb} only in part: ${outcome.message ?? "Discord stopped the run."}`;
    const counts = `Created ${r.created} · updated ${r.updated} · removed ${r.deleted} · unchanged ${r.unchanged}`;
    const notes = r.notes.slice(0, 6).map(n => `• ${n}`);
    return [head, counts, ...notes].join("\n").slice(0, 1900);
}
function actor(interaction) {
    return { id: interaction.user.id, name: interaction.user.username };
}
async function status(interaction) {
    const guild = interaction.guild;
    if (!(0, discordApi_1.botCanManageGuild)(guild)) {
        await interaction.editReply({ content: `ℹ️ ${discordApi_1.MANAGE_SERVER_HELP}`, components: [(0, setupKit_1.dashboardRow)(guild.id, PAGE)] });
        return;
    }
    const state = await store_1.mongoNativeStore.get(guild.id);
    try {
        const { lines, others } = await (0, status_1.ownedRuleLines)((0, discordApi_1.discordRulesApi)(interaction.client, guild.id), interaction.client.user.id, state.ruleIds);
        const embed = new discord_js_1.EmbedBuilder()
            .setColor(0x5865F2)
            .setTitle(`🛡️ Discord AutoMod rules made by Aegis (${lines.length})`)
            .setDescription((lines.length ? lines.join("\n") : "None yet. Run `/automod discord setup` to create the recommended set.").slice(0, 4000))
            .setFooter({ text: `${OFFLINE_NOTE}${others ? ` ${others} other rule(s) here were made by people or other apps; Aegis leaves them alone.` : ""}`.slice(0, 2048) });
        if (state.lastSyncAt)
            embed.addFields({ name: "Last change", value: `<t:${Math.floor(state.lastSyncAt.getTime() / 1000)}:R>${state.lastError ? ` · ${state.lastError.slice(0, 200)}` : ""}` });
        await interaction.editReply({ embeds: [embed], components: [(0, setupKit_1.dashboardRow)(guild.id, PAGE)], allowedMentions: { parse: [] } });
    }
    catch (err) {
        const message = err instanceof sync_1.RuleApiError ? err.message : "Couldn't read the rules from Discord just now. Try again in a minute.";
        await interaction.editReply({ content: `❌ ${message}`, components: [] });
    }
}
async function handleDiscordAutomod(interaction, sub) {
    await interaction.deferReply({ flags: discord_js_1.MessageFlags.Ephemeral });
    const guild = interaction.guild;
    if (!guild)
        return;
    if (sub === "status")
        return status(interaction);
    if (sub === "remove") {
        const answer = await (0, confirmation_1.requestConfirmation)(interaction, {
            content: "⚠️ Delete every Discord AutoMod rule Aegis made in this server? Rules made by people or other apps stay. Aegis's own automod keeps running.",
            confirmLabel: "Remove Aegis's rules",
        });
        if (answer !== "confirmed")
            return;
    }
    const outcome = await (0, service_1.runNativeForGuild)(interaction.client, guild, {
        op: sub === "setup" ? "setup" : sub === "remove" ? "remove" : "sync",
        actor: actor(interaction),
        source: "command",
        ...(sub === "setup" ? {
            kinds: { profile: interaction.options.getBoolean("member_names") === true },
            customMessage: interaction.options.getString("message"),
        } : {}),
    });
    const verb = sub === "setup" ? "set up" : sub === "remove" ? "rules removed" : "synced";
    const tail = sub === "remove" || !outcome.result ? "" : `\n${OFFLINE_NOTE}`;
    await interaction.editReply({ content: `${outcomeText(outcome, verb)}${tail}`, components: [(0, setupKit_1.dashboardRow)(guild.id, PAGE)], allowedMentions: { parse: [] } });
}
const OFFER_ID = "native_automod_offer";
/** The opt-in button shown after a preset is applied. */
function nativeOfferRow() {
    return new discord_js_1.ActionRowBuilder().addComponents(new discord_js_1.ButtonBuilder().setCustomId(OFFER_ID).setStyle(discord_js_1.ButtonStyle.Primary).setLabel("Also add Discord AutoMod rules").setEmoji("🛡️"));
}
/**
 * Wait for the invoker to press the opt-in button on `message`, then set up
 * the native rules and answer privately. Nothing happens if they don't.
 */
async function awaitNativeOffer(interaction, message, source, keepRows) {
    const click = await message.awaitMessageComponent({
        componentType: discord_js_1.ComponentType.Button,
        time: 120_000,
        filter: i => i.customId === OFFER_ID && i.user.id === interaction.user.id,
    }).catch(() => null);
    await interaction.editReply({ components: keepRows }).catch(() => null);
    if (!click || !interaction.guild)
        return;
    // The preset is already saved; a lost button press must not read as a failed preset.
    const deferred = await click.deferReply({ flags: discord_js_1.MessageFlags.Ephemeral }).then(() => true, () => false);
    if (!deferred)
        return;
    const outcome = await (0, service_1.runNativeForGuild)(interaction.client, interaction.guild, { op: "setup", actor: actor(interaction), source });
    await click.editReply({ content: `${outcomeText(outcome, "set up")}${outcome.result ? `\n${OFFLINE_NOTE}` : ""}`, allowedMentions: { parse: [] } }).catch(() => null);
}
