"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.command = void 0;
exports.premiumDashboardUrl = premiumDashboardUrl;
exports.premiumStatusLine = premiumStatusLine;
exports.howToGetLine = howToGetLine;
/**
 * /premium: this server's Aegis Premium status, what it adds, and Discord's
 * native Subscribe button. Premium is sold only as a Discord in-app
 * subscription, never through a web checkout. Anyone in the server may run it;
 * the reply is private. Premium is in Alpha, so the reply is labelled Alpha;
 * without the Discord SKU configured it shows the server's status and what
 * Premium adds, says purchases open soon, and links the support server where
 * alpha access is given by request.
 */
const discord_js_1 = require("discord.js");
const embedStyle_1 = require("../../utils/embedStyle");
const links_1 = require("../../config/links");
const premiumAlpha_1 = require("../../config/premiumAlpha");
const discordSku_1 = require("../../config/discordSku");
const discordEntitlements_1 = require("../../services/discordEntitlements");
const premium_1 = require("../../config/premium");
const premium_2 = require("../../services/premium");
const premiumState_1 = require("../../services/premiumState");
/** The dashboard page showing the server's Premium status (and, for an earlier Stripe subscriber, the billing portal). */
function premiumDashboardUrl(guildId) {
    return (0, links_1.siteUrl)(`/dashboard/${encodeURIComponent(guildId)}/premium`);
}
const ts = (d, style = "D") => `<t:${Math.floor(d.getTime() / 1000)}:${style}>`;
/** The status line for a summary. Pure. */
function premiumStatusLine(s) {
    const e = s?.entitlement;
    if (!s || !e)
        return "This server doesn't have Premium.";
    if ((0, premiumAlpha_1.isAlphaGrant)(e)) {
        if (!s.premium)
            return "This server's Premium alpha access has ended.";
        return `${premium_1.PREMIUM_BADGE} alpha access is on${e.cancelAt ? ` until ${ts(e.cancelAt)}` : ""}.`;
    }
    if (s.premium && e.status === "past_due") {
        const end = (0, premiumState_1.graceEndsAt)(e);
        return `${premium_1.PREMIUM_BADGE} is on, but the last payment failed. It stays on until ${end ? ts(end, "f") : `${premium_1.PREMIUM_GRACE_DAYS} days after the failure`} while the payment is retried.`;
    }
    if (s.premium && e.cancelAt)
        return `${premium_1.PREMIUM_BADGE} is on until ${ts(e.cancelAt)}, then ends (the subscription was cancelled).`;
    if (s.premium)
        return `${premium_1.PREMIUM_BADGE} is on${e.currentPeriodEnd ? `, renewing ${ts(e.currentPeriodEnd)}` : ""}.`;
    if (e.status === "paused")
        return "Premium is paused for this server.";
    return "This server doesn't have Premium. Its earlier subscription has ended.";
}
/** How to get Premium, for the embed. Pure. */
function howToGetLine(onSale) {
    if (!onSale)
        return `**${premium_1.PREMIUM_PRICE_LABEL} per server** once purchases open in Discord. ${premiumAlpha_1.PURCHASES_OPEN_SOON_TEXT} Nothing is charged during the alpha.`;
    return `**${premium_1.PREMIUM_PRICE_LABEL} per server** (Discord shows the price in your local currency). Anyone in the server can subscribe in Discord: press **Subscribe** below, or open Aegis's profile and choose **Subscribe**. Discord handles billing, cancellation and refunds.`;
}
exports.command = {
    data: new discord_js_1.SlashCommandBuilder()
        .setName("premium")
        .setDescription("This server's Aegis Premium (Alpha) status, what it adds, and how to get it.")
        .setContexts(discord_js_1.InteractionContextType.Guild),
    guildOnly: true,
    execute: async (interaction) => {
        if (!interaction.guildId)
            return;
        const offer = (0, discordSku_1.discordPremiumOffer)();
        await interaction.deferReply({ flags: discord_js_1.MessageFlags.Ephemeral });
        if (offer && interaction.entitlements && interaction.entitlements.size > 0) {
            for (const ent of interaction.entitlements.values()) {
                if (ent.guildId === interaction.guildId) {
                    await (0, discordEntitlements_1.applyDiscordEntitlement)(ent).catch(() => null);
                }
            }
        }
        const summary = await (0, premium_2.premiumSummary)(interaction.guildId).catch(() => null);
        const embed = new discord_js_1.EmbedBuilder()
            .setColor(embedStyle_1.COLORS.brand)
            .setTitle(`${summary?.premium ? `${premium_1.PREMIUM_BADGE} · ${interaction.guild?.name ?? "This server"}` : "Aegis Premium"}${(0, premiumAlpha_1.alphaSuffix)()}`)
            .setDescription(`${summary ? premiumStatusLine(summary) : "I couldn't read this server's Premium status just now."}\n\n${howToGetLine(offer !== null)}`)
            .addFields({ name: "What Premium adds", value: (0, premium_1.premiumBenefitLines)().map(l => `• ${l}`).join("\n").slice(0, 1024) }, { name: "Nothing free changes", value: "Every feature stays free. If Premium ends, nothing you made is deleted; you just can't add more past the free limits.", inline: false })
            .setFooter((0, embedStyle_1.footer)("Premium is per server"));
        const buttons = [];
        if (!offer) {
            if (!summary?.premium)
                buttons.push(new discord_js_1.ButtonBuilder().setLabel("Request alpha access").setStyle(discord_js_1.ButtonStyle.Link).setURL((0, links_1.supportServerUrl)()));
            buttons.push(new discord_js_1.ButtonBuilder().setLabel("Set up on the dashboard").setStyle(discord_js_1.ButtonStyle.Link).setURL(premiumDashboardUrl(interaction.guildId)));
        }
        else if (!summary?.premium) {
            // Discord's native Subscribe button for the Premium SKU: the purchase happens in Discord.
            buttons.push(new discord_js_1.ButtonBuilder().setStyle(discord_js_1.ButtonStyle.Premium).setSKUId(offer.skuId));
        }
        else {
            buttons.push(new discord_js_1.ButtonBuilder().setLabel("Premium status").setStyle(discord_js_1.ButtonStyle.Link).setURL(premiumDashboardUrl(interaction.guildId)));
        }
        buttons.push(new discord_js_1.ButtonBuilder().setLabel("About Premium").setStyle(discord_js_1.ButtonStyle.Link).setURL((0, links_1.siteUrl)("/premium")));
        const row = new discord_js_1.ActionRowBuilder().addComponents(buttons);
        await interaction.editReply({ embeds: [embed], components: [row] });
    },
};
