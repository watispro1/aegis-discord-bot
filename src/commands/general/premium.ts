/**
 * /premium: this server's Thalor Premium status, what it adds, and how to buy
 * it: Discord's native Subscribe button (when the Discord SKU is configured)
 * and a "Pay on the website" link to the server's dashboard Premium page, where
 * Stripe checkout starts (when web checkout is on). Each is hidden when not
 * configured. Anyone in the server may run it; the reply is private. Premium is
 * in Alpha, so the reply is labelled Alpha; with neither route configured it
 * shows the server's status and what Premium adds, says purchases open soon,
 * and links the support server where alpha access is given by request.
 */
import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChatInputCommandInteraction,
  EmbedBuilder,
  InteractionContextType,
  MessageFlags,
  SlashCommandBuilder,
} from "discord.js";
import type { Command } from "../../types/discord";
import { COLORS, footer } from "../../utils/embedStyle";
import { siteUrl, supportServerUrl } from "../../config/links";
import { PURCHASES_OPEN_SOON_TEXT, alphaSuffix, isAlphaGrant } from "../../config/premiumAlpha";
import { discordPremiumOffer } from "../../config/discordSku";
import { webCheckoutEnabled } from "../../config/stripe";
import { PAY_ON_WEBSITE_LABEL } from "../../web/pages/billingCopy";
import { applyDiscordEntitlement } from "../../services/discordEntitlements";
import { PREMIUM_BADGE, PREMIUM_GRACE_DAYS, PREMIUM_PRICE_LABEL, premiumBenefitLines } from "../../config/premium";
import { premiumSummary, type PremiumSummary } from "../../services/premium";
import { graceEndsAt } from "../../services/premiumState";

/** The dashboard page showing the server's Premium status, web checkout, and (for a website subscriber) the billing portal. */
export function premiumDashboardUrl(guildId: string): string {
  return siteUrl(`/dashboard/${encodeURIComponent(guildId)}/premium`);
}

const ts = (d: Date, style = "D") => `<t:${Math.floor(d.getTime() / 1000)}:${style}>`;

/** The status line for a summary. Pure. */
export function premiumStatusLine(s: PremiumSummary | null): string {
  const e = s?.entitlement;
  if (!s || !e) return "This server doesn't have Premium.";
  if (isAlphaGrant(e)) {
    if (!s.premium) return "This server's Premium alpha access has ended.";
    return `${PREMIUM_BADGE} alpha access is on${e.cancelAt ? ` until ${ts(e.cancelAt)}` : ""}.`;
  }
  if (s.premium && e.status === "past_due") {
    const end = graceEndsAt(e);
    return `${PREMIUM_BADGE} is on, but the last payment failed. It stays on until ${end ? ts(end, "f") : `${PREMIUM_GRACE_DAYS} days after the failure`} while the payment is retried.`;
  }
  if (s.premium && e.cancelAt) return `${PREMIUM_BADGE} is on until ${ts(e.cancelAt)}, then ends (the subscription was cancelled).`;
  if (s.premium) return `${PREMIUM_BADGE} is on${e.currentPeriodEnd ? `, renewing ${ts(e.currentPeriodEnd)}` : ""}.`;
  if (e.status === "paused") return "Premium is paused for this server.";
  if (e.status === "incomplete") return "The payment for this server's Premium hasn't cleared yet. It turns on as soon as Stripe confirms it.";
  return "This server doesn't have Premium. Its earlier subscription has ended.";
}

/** How to get Premium, for the embed. Pure. */
export function howToGetLine(discordOnSale: boolean, webOnSale = false): string {
  if (!discordOnSale && !webOnSale) return `**${PREMIUM_PRICE_LABEL} per server** once purchases open. ${PURCHASES_OPEN_SOON_TEXT} Nothing is charged during the alpha.`;
  const ways: string[] = [];
  if (discordOnSale) ways.push("subscribe in Discord: press **Subscribe** below, or open Thalor's profile and choose **Subscribe**. Discord handles billing, cancellation and refunds");
  if (webOnSale) ways.push(`pay on the website: press **${PAY_ON_WEBSITE_LABEL}** below to open this server's Premium page on the dashboard, where Stripe takes the payment and the buyer can manage or cancel it later`);
  const price = discordOnSale ? `**${PREMIUM_PRICE_LABEL} per server** (Discord shows the price in your local currency).` : `**${PREMIUM_PRICE_LABEL} per server**.`;
  return `${price} Anyone in the server can ${ways.join("; or ")}.`;
}

/**
 * The purchase buttons for /premium, before "About Premium". Pure. Discord's
 * native Subscribe (SKU) button when the SKU is set, "Pay on the website" (a link
 * to the dashboard Premium page) when web checkout is on; each hidden otherwise.
 */
export function premiumButtons(o: { discordSkuId: string | null; web: boolean; premium: boolean; dashboardUrl: string }): ButtonBuilder[] {
  const out: ButtonBuilder[] = [];
  if (!o.discordSkuId && !o.web) {
    if (!o.premium) out.push(new ButtonBuilder().setLabel("Request alpha access").setStyle(ButtonStyle.Link).setURL(supportServerUrl()));
    out.push(new ButtonBuilder().setLabel("Set up on the dashboard").setStyle(ButtonStyle.Link).setURL(o.dashboardUrl));
    return out;
  }
  if (o.premium) {
    out.push(new ButtonBuilder().setLabel("Premium status").setStyle(ButtonStyle.Link).setURL(o.dashboardUrl));
    return out;
  }
  // Discord's native Subscribe button for the Premium SKU: the purchase happens in Discord.
  if (o.discordSkuId) out.push(new ButtonBuilder().setStyle(ButtonStyle.Premium).setSKUId(o.discordSkuId));
  if (o.web) out.push(new ButtonBuilder().setLabel(PAY_ON_WEBSITE_LABEL).setStyle(ButtonStyle.Link).setURL(o.dashboardUrl));
  return out;
}

export const command: Command = {
  data: new SlashCommandBuilder()
    .setName("premium")
    .setDescription("This server's Thalor Premium (Alpha) status, what it adds, and how to get it.")
    .setContexts(InteractionContextType.Guild),

  guildOnly: true,

  execute: async (interaction: ChatInputCommandInteraction) => {
    if (!interaction.guildId) return;
    const offer = discordPremiumOffer();
    const web = webCheckoutEnabled();
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    if (offer && interaction.entitlements && interaction.entitlements.size > 0) {
      for (const ent of interaction.entitlements.values()) {
        if (ent.guildId === interaction.guildId) {
          await applyDiscordEntitlement(ent).catch(() => null);
        }
      }
    }
    const summary = await premiumSummary(interaction.guildId).catch(() => null);
    const embed = new EmbedBuilder()
      .setColor(COLORS.brand)
      .setTitle(`${summary?.premium ? `${PREMIUM_BADGE} · ${interaction.guild?.name ?? "This server"}` : "Thalor Premium"}${alphaSuffix()}`)
      .setDescription(`${summary ? premiumStatusLine(summary) : "I couldn't read this server's Premium status just now."}\n\n${howToGetLine(offer !== null, web)}`)
      .addFields({ name: "What Premium adds", value: premiumBenefitLines().map(l => `• ${l}`).join("\n").slice(0, 1024) },
        { name: "Nothing free changes", value: "Every feature stays free. If Premium ends, nothing you made is deleted; you just can't add more past the free limits.", inline: false })
      .setFooter(footer("Premium is per server"));

    const buttons: ButtonBuilder[] = [];
    buttons.push(...premiumButtons({ discordSkuId: offer?.skuId ?? null, web, premium: Boolean(summary?.premium), dashboardUrl: premiumDashboardUrl(interaction.guildId) }));
    buttons.push(new ButtonBuilder().setLabel("About Premium").setStyle(ButtonStyle.Link).setURL(siteUrl("/premium")));
    const row = new ActionRowBuilder<ButtonBuilder>().addComponents(buttons);
    await interaction.editReply({ embeds: [embed], components: [row] });
  },
};
