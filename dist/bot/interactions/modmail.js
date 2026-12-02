"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.MODMAIL_REPLY_BUTTON = exports.MODMAIL_PICK_ID = exports.modmailRoutes = void 0;
/**
 * ModMail components.
 * - mm_pick:<open|new>   server picker in the member's DMs
 * - mm_reply:<a|n>       staff Reply / Reply anonymously buttons → modal
 * - mm_replymodal:<a|n>  the reply modal
 * - mm_close             Close button → confirm (mm_closeyes)
 */
const discord_js_1 = require("discord.js");
const configuration_1 = require("../../services/configuration");
const modmailLogic_1 = require("../../services/modmailLogic");
Object.defineProperty(exports, "MODMAIL_PICK_ID", { enumerable: true, get: function () { return modmailLogic_1.MODMAIL_PICK_ID; } });
Object.defineProperty(exports, "MODMAIL_REPLY_BUTTON", { enumerable: true, get: function () { return modmailLogic_1.MODMAIL_REPLY_BUTTON; } });
const modmailService_1 = require("../../services/modmailService");
const premium_1 = require("../../services/premium");
async function staffGate(i) {
    if (!i.inGuild() || !i.guild)
        return false;
    const cfg = (0, modmailLogic_1.normalizeModmailConfig)((await (0, configuration_1.getGuildConfig)(i.guild.id)).modmail);
    const rawRoles = i.member?.roles;
    const roleIds = Array.isArray(rawRoles)
        ? rawRoles
        : [...(rawRoles?.cache?.keys() ?? [])];
    const ok = (0, modmailLogic_1.isModmailStaff)(cfg, { roleIds, manageGuild: i.memberPermissions?.has(discord_js_1.PermissionFlagsBits.ManageGuild) === true });
    if (!ok)
        await i.reply({ content: "❌ Only ModMail staff (the staff role or Manage Server) can do this.", flags: discord_js_1.MessageFlags.Ephemeral });
    return ok;
}
exports.modmailRoutes = [
    {
        name: "modmail-pick",
        match: /^mm_pick:(open|new)$/,
        async handle(i) {
            if (!i.isStringSelectMenu())
                return;
            const guildId = i.values[0];
            const msg = (0, modmailService_1.takePending)(i.user.id);
            if (!msg) {
                await i.update({ content: "That message expired. Send it again.", components: [] });
                return;
            }
            await i.deferUpdate();
            const r = await (0, modmailService_1.deliverToGuild)(i.client, guildId, i.user, msg.content, msg.attachments);
            const name = i.client.guilds.cache.get(guildId)?.name ?? "that server";
            await i.editReply({ content: r.ok ? `✅ Sent to **${name}** staff.` : `⚠️ ${r.error}`, components: [] });
        },
    },
    {
        name: "modmail-reply-button",
        match: /^mm_reply:([an])$/,
        async handle(i, m) {
            if (!i.isButton() || !(await staffGate(i)))
                return;
            const modal = new discord_js_1.ModalBuilder().setCustomId(`${modmailLogic_1.MODMAIL_REPLY_MODAL}:${m[1]}`).setTitle(m[1] === "a" ? "Reply anonymously" : "Reply to member")
                .addComponents(new discord_js_1.ActionRowBuilder().addComponents(new discord_js_1.TextInputBuilder().setCustomId("text").setLabel("Message").setStyle(discord_js_1.TextInputStyle.Paragraph).setMaxLength(modmailLogic_1.MODMAIL_REPLY_MAX).setRequired(true)));
            await i.showModal(modal);
        },
    },
    {
        name: "modmail-reply-modal",
        match: /^mm_replymodal:([an])$/,
        async handle(i, m) {
            if (!i.isModalSubmit() || !(await staffGate(i)))
                return;
            await i.deferReply({ flags: discord_js_1.MessageFlags.Ephemeral });
            const r = await (0, modmailService_1.staffReply)(i.client, { guild: i.guild, threadId: i.channelId, staff: i.user, content: i.fields.getTextInputValue("text"), anonymous: m[1] === "a" });
            await i.editReply({ content: r.ok ? "✅ Sent to the member." : `❌ ${r.error}` });
        },
    },
    {
        name: "modmail-close",
        match: new RegExp(`^(${modmailLogic_1.MODMAIL_CLOSE_BUTTON}|${modmailLogic_1.MODMAIL_CLOSE_CONFIRM})$`),
        async handle(i) {
            if (!i.isButton() || !(await staffGate(i)))
                return;
            if (i.customId === modmailLogic_1.MODMAIL_CLOSE_BUTTON) {
                await i.reply({
                    content: `Close this conversation? The member is told and the transcript is kept for ${await (0, premium_1.premiumLimitQuick)(i.guildId, "modmailTranscriptDays")} days.`,
                    components: [new discord_js_1.ActionRowBuilder().addComponents(new discord_js_1.ButtonBuilder().setCustomId(modmailLogic_1.MODMAIL_CLOSE_CONFIRM).setLabel("Close").setStyle(discord_js_1.ButtonStyle.Danger))],
                    flags: discord_js_1.MessageFlags.Ephemeral,
                });
                return;
            }
            await i.deferUpdate();
            const r = await (0, modmailService_1.closeTicket)(i.client, { guild: i.guild, threadId: i.channelId, staff: i.user, reason: null });
            await i.editReply({ content: r.ok ? "🔒 Closed." : `❌ ${r.error}`, components: [] });
        },
    },
];
