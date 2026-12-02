"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.verificationWarnings = verificationWarnings;
exports.buildVerificationEmbed = buildVerificationEmbed;
exports.verifyInfo = verifyInfo;
exports.verifyDisable = verifyDisable;
/** /verify info (settings card with a two-step disable) and /verify disable. */
const discord_js_1 = require("discord.js");
const collectorGuard_1 = require("../../../utils/collectorGuard");
const confirmation_1 = require("../../../utils/confirmation");
const mongo_1 = require("../../../database/mongo");
const verificationService_1 = require("../../../services/verificationService");
const setupKit_1 = require("../../config/kit/setupKit");
const members_1 = require("./members");
const PAGE = "settings/verification";
/** Problems an admin should fix for verification to work, as short lines. */
function verificationWarnings(guild, cfg, canKick) {
    const out = [];
    const roleProblem = cfg.verifiedRoleId ? (0, members_1.verifiedRoleProblem)(guild, cfg.verifiedRoleId) : "❌ No verified role is set.";
    if (roleProblem)
        out.push(roleProblem.replace(/^❌ /, "⚠️ "));
    if (!cfg.channelId || !cfg.messageId)
        out.push("⚠️ No panel is posted. Run `/verify setup` to post one.");
    if (cfg.kickUnverifiedMinutes > 0 && !canKick)
        out.push("⚠️ Auto-kick is on but Aegis lacks **Kick Members**.");
    return out;
}
function buildVerificationEmbed(cfg, warnings = []) {
    const embed = new discord_js_1.EmbedBuilder().setTitle("🛡️ Verification Settings").setTimestamp();
    if (!cfg || !cfg.enabled) {
        return embed.setColor(0xED4245).setDescription("The verification system is currently **disabled**.\nUse `/verify setup` to post a panel and turn it on.");
    }
    return embed
        .setColor(warnings.length ? 0xFEE75C : 0x3498DB)
        .setDescription(warnings.join("\n") || null)
        .addFields({ name: "🟢 Status", value: "**Enabled**", inline: true }, { name: "⚙️ Mode", value: cfg.type === "captcha" ? "`CAPTCHA` (a quick maths question)" : "`BUTTON` (one click)", inline: true }, { name: "🛡️ Verified Role", value: `<@&${cfg.verifiedRoleId}>`, inline: true }, { name: "📌 Channel", value: cfg.channelId ? `<#${cfg.channelId}>` : "Not set", inline: true }, { name: "📨 Panel", value: cfg.channelId && cfg.messageId ? `[Jump to panel](https://discord.com/channels/${cfg.guildId}/${cfg.channelId}/${cfg.messageId})` : "Not posted", inline: true }, { name: "👢 Auto-kick", value: cfg.kickUnverifiedMinutes > 0 ? `Unverified after ${cfg.kickUnverifiedMinutes} min` : "Off", inline: true });
}
const askRow = (guildId) => new discord_js_1.ActionRowBuilder().addComponents(new discord_js_1.ButtonBuilder().setCustomId("verify_disable_quick").setLabel("Disable Verification").setStyle(discord_js_1.ButtonStyle.Danger).setEmoji("🔴"), (0, setupKit_1.dashboardButton)(guildId, PAGE));
const confirmRow = () => new discord_js_1.ActionRowBuilder().addComponents(new discord_js_1.ButtonBuilder().setCustomId("verify_disable_confirm").setLabel("Yes, disable it").setStyle(discord_js_1.ButtonStyle.Danger), new discord_js_1.ButtonBuilder().setCustomId("verify_disable_cancel").setLabel("Cancel").setStyle(discord_js_1.ButtonStyle.Secondary));
async function verifyInfo(interaction, guild) {
    await interaction.deferReply({ flags: discord_js_1.MessageFlags.Ephemeral });
    const config = await (0, verificationService_1.getVerificationConfig)(guild.id);
    const on = Boolean(config?.enabled);
    const warnings = config && on ? verificationWarnings(guild, config, (0, setupKit_1.botHas)(guild, discord_js_1.PermissionFlagsBits.KickMembers)) : [];
    const sent = await interaction.editReply({
        embeds: [buildVerificationEmbed(config, warnings)],
        components: on ? [askRow(guild.id)] : [(0, setupKit_1.dashboardRow)(guild.id, PAGE)],
        allowedMentions: { parse: [] },
    });
    if (!on)
        return;
    const collector = sent.createMessageComponentCollector({
        componentType: discord_js_1.ComponentType.Button,
        time: 60_000,
        filter: (i) => i.user.id === interaction.user.id,
    });
    collector.on("collect", (i) => (0, collectorGuard_1.guardCollect)("verify", i, async () => {
        if (i.customId === "verify_disable_quick") {
            await i.update({ content: "⚠️ Disable verification? New members won't be able to verify until you run `/verify setup` again.", components: [confirmRow()] });
            return;
        }
        if (i.customId === "verify_disable_cancel") {
            await i.update({ content: "", components: [askRow(guild.id)] });
            return;
        }
        if (i.customId === "verify_disable_confirm") {
            await i.deferUpdate();
            await mongo_1.VerificationModel.updateOne({ guildId: guild.id }, { $set: { enabled: false } });
            await i.editReply({ content: "🔴 Verification has been disabled.", embeds: [buildVerificationEmbed(await (0, verificationService_1.getVerificationConfig)(guild.id))], components: [(0, setupKit_1.dashboardRow)(guild.id, PAGE)] });
            collector.stop("done");
        }
    }));
    collector.on("end", (_c, reason) => {
        if (reason !== "done")
            interaction.editReply({ content: "", components: [(0, setupKit_1.dashboardRow)(guild.id, PAGE)] }).catch(() => null);
    });
}
async function verifyDisable(interaction, guild) {
    await interaction.deferReply({ flags: discord_js_1.MessageFlags.Ephemeral });
    const config = await (0, verificationService_1.getVerificationConfig)(guild.id);
    if (!config || !config.enabled) {
        await interaction.editReply("ℹ️ Verification is already off. Turn it on with `/verify setup`.");
        return;
    }
    const answer = await (0, confirmation_1.requestConfirmation)(interaction, {
        content: `⚠️ Disable verification? New members won't be able to verify, and members waiting on <@&${config.verifiedRoleId}> stay without it until you run \`/verify setup\` again.`,
        confirmLabel: "Disable verification",
    });
    if (answer !== "confirmed")
        return;
    await mongo_1.VerificationModel.updateOne({ guildId: guild.id }, { $set: { enabled: false } });
    await interaction.editReply({
        content: "",
        embeds: [
            new discord_js_1.EmbedBuilder()
                .setColor(0xED4245)
                .setTitle("🔴 Verification Disabled")
                .setDescription("The verification system has been disabled. The panel stays posted but no longer hands out the role; your settings are kept for next time.")
                .setTimestamp(),
        ],
        components: [(0, setupKit_1.dashboardRow)(guild.id, PAGE)],
    });
}
