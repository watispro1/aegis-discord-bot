"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.command = void 0;
exports.presetEmbed = presetEmbed;
const discord_js_1 = require("discord.js");
const presetService_1 = require("../../services/presetService");
const automod_1 = require("../../services/automod");
const configuration_1 = require("../../services/configuration");
const confirmation_1 = require("../../utils/confirmation");
const logger_1 = require("../../utils/logger");
const setupKit_1 = require("./kit/setupKit");
const discord_1 = require("../automod/automod/discord");
const PRESET_CHOICES = [
    { name: "Casual Server", value: "casual" },
    { name: "Standard Community", value: "community" },
    { name: "Gaming Hub", value: "gaming" },
    { name: "Strict Security", value: "strict" },
];
function isPresetType(value) {
    return value !== null && Object.prototype.hasOwnProperty.call(presetService_1.PRESETS, value);
}
const ACTION = { delete: "delete", warn: "delete + warn", timeout: "delete + timeout" };
/** The card describing a preset: every setting it changes. Pure. */
function presetEmbed(preset, title = `⚙️ Server Preset: ${preset.name}`) {
    const a = preset.automod;
    const rule = (on, action, extra = "") => `${on ? "🟢 On" : "🔴 Off"}${on ? ` · ${ACTION[action]}` : ""}${extra}`;
    return new discord_js_1.EmbedBuilder()
        .setTitle(title)
        .setColor(0x3498DB)
        .setDescription(preset.description)
        .addFields({ name: "🔤 Blocked words", value: rule(a.words.enabled, a.words.action), inline: true }, { name: "🔗 Links", value: rule(a.links.enabled, a.links.action), inline: true }, { name: "📢 Mention spam", value: rule(a.mentions.enabled, a.mentions.action, ` · limit ${a.mentions.threshold}`), inline: true }, { name: "⚡ Message spam", value: rule(a.spam.enabled, a.spam.action, ` · ${a.spam.maxMessages} msgs / ${a.spam.windowSeconds}s`), inline: true }, { name: "📈 Warning escalation", value: preset.escalation.thresholds.map(t => `• ${t.atWarnings} warnings → \`${t.action.toUpperCase()}\`${t.durationMinutes ? ` (${t.durationMinutes} min)` : ""}`).join("\n") || "None", inline: false })
        .setFooter({ text: "Other automod rules, allow-lists, exemptions and your own blocked words are kept." });
}
/**
 * Apply a preset without losing what it doesn't cover: the preset service
 * replaces the blocked-word list and the escalation block, so the server's own
 * words and its warning-expiry setting are put back afterwards.
 */
async function applyKeepingCustom(guildId, type) {
    const [beforeAutomod, beforeGuild] = await Promise.all([(0, automod_1.getAutomodConfig)(guildId), (0, configuration_1.getGuildConfig)(guildId)]);
    const applied = await (0, presetService_1.applyPreset)(guildId, type);
    const after = await (0, automod_1.getAutomodConfig)(guildId);
    const merged = [...new Set([...after.words.list, ...beforeAutomod.words.list])];
    if (merged.length !== after.words.list.length)
        await (0, automod_1.updateAutomodConfig)(guildId, { words: { list: merged } });
    const expiry = beforeGuild.escalation?.warnExpiryDays ?? null;
    if (expiry !== null)
        await (0, configuration_1.updateGuildConfig)(guildId, { escalation: { ...applied.escalation, warnExpiryDays: expiry } });
    return applied;
}
exports.command = {
    data: new discord_js_1.SlashCommandBuilder()
        .setName("preset")
        .setDescription("Apply a ready-made automod and warning-escalation setup in one step.")
        .setDMPermission(false)
        .addSubcommand(sub => sub
        .setName("apply")
        .setDescription("Apply a preset to automod and escalation (Administrator; asks to confirm).")
        .addStringOption(opt => opt.setName("type").setDescription("Preset to apply").setRequired(true).addChoices(...PRESET_CHOICES)))
        .addSubcommand(sub => sub
        .setName("view")
        .setDescription("See exactly what a preset would change (default: Standard Community).")
        .addStringOption(opt => opt.setName("type").setDescription("Preset to inspect").setRequired(false).addChoices(...PRESET_CHOICES))),
    category: "config",
    guildOnly: true,
    async execute(interaction) {
        if (!interaction.guild)
            return;
        const subcommand = interaction.options.getSubcommand();
        const raw = interaction.options.getString("type");
        if (subcommand === "view") {
            const type = isPresetType(raw) ? raw : "community";
            await interaction.reply({ embeds: [presetEmbed(presetService_1.PRESETS[type])], flags: discord_js_1.MessageFlags.Ephemeral });
            return;
        }
        if (subcommand === "apply") {
            if (!interaction.memberPermissions?.has(discord_js_1.PermissionFlagsBits.Administrator)) {
                await (0, setupKit_1.replyError)(interaction, "❌ You need `Administrator` permission to apply presets.");
                return;
            }
            if (!isPresetType(raw)) {
                await (0, setupKit_1.replyError)(interaction, "❌ Unknown preset. Pick one from the list.");
                return;
            }
            await interaction.deferReply({ flags: discord_js_1.MessageFlags.Ephemeral });
            const answer = await (0, confirmation_1.requestConfirmation)(interaction, {
                content: "⚠️ This replaces your blocked-words, links, mention-spam and spam rule settings and your warning escalation steps with the preset below. Your own blocked words are kept.",
                embeds: [presetEmbed(presetService_1.PRESETS[raw], `Apply ${presetService_1.PRESETS[raw].name}?`)],
                confirmLabel: "Apply preset",
            });
            if (answer !== "confirmed")
                return;
            try {
                const applied = await applyKeepingCustom(interaction.guild.id, raw);
                const link = (0, setupKit_1.dashboardRow)(interaction.guild.id, "settings/automod", "Review automod on dashboard");
                const sent = await interaction.editReply({
                    content: "Optional: Aegis can also create Discord's own AutoMod rules from these settings. They run inside Discord, even while Aegis is offline.",
                    embeds: [presetEmbed(applied, `✅ Applied Preset: ${applied.name}`).setColor(0x2ECC71)],
                    components: [link, (0, discord_1.nativeOfferRow)()],
                });
                await (0, discord_1.awaitNativeOffer)(interaction, sent, "preset", [link]);
            }
            catch (err) {
                logger_1.logger.error(`Failed to apply preset ${raw} in guild ${interaction.guild.id}`, err);
                await interaction.editReply({ content: "❌ Couldn't apply the preset. Some settings may have changed; check `/automod status`.", embeds: [], components: [] });
            }
        }
    },
};
exports.default = exports.command;
