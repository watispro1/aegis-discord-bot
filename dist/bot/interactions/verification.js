"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.verificationRoutes = exports.CAPTCHA_INPUT_ID = exports.CAPTCHA_MODAL_ID = void 0;
/**
 * Verification button and the CAPTCHA modal.
 *
 * customIds (unchanged): verify_start (button), verify_captcha_modal (modal) with input verify_captcha_answer
 */
const discord_js_1 = require("discord.js");
const verificationService_1 = require("../../services/verificationService");
const verificationLogic_1 = require("../../services/verificationLogic");
const deadline_1 = require("../../utils/deadline");
exports.CAPTCHA_MODAL_ID = "verify_captcha_modal";
exports.CAPTCHA_INPUT_ID = "verify_captcha_answer";
const MEMBER_NOT_FOUND = "❌ Unable to locate your member record in this server. Please rejoin or try again.";
exports.verificationRoutes = [
    {
        name: "verify-start",
        match: "verify_start",
        async handle(interaction) {
            if (!interaction.isButton() || !interaction.guild || !interaction.member)
                return;
            // The CAPTCHA modal must be the first response, so it cannot follow a defer.
            // Read the config within the response budget; if the database is slower
            // than that, defer and answer in text instead of letting the click expire.
            const loading = (0, verificationService_1.getVerificationConfig)(interaction.guild.id);
            const quick = await (0, deadline_1.withinDeadline)(loading, deadline_1.INTERACTION_RESPONSE_BUDGET_MS);
            if (!quick.ok) {
                await interaction.deferReply({ flags: discord_js_1.MessageFlags.Ephemeral });
                const config = await loading;
                if (config?.enabled && config.type === "captcha") {
                    await interaction.editReply({ content: "⌛ Verification took too long to load. Press the verify button again." });
                    return;
                }
                const member = await interaction.guild.members.fetch(interaction.user.id).catch(() => null);
                if (!member) {
                    await interaction.editReply({ content: MEMBER_NOT_FOUND });
                    return;
                }
                const result = await (0, verificationService_1.processVerification)(interaction.guild, member);
                await interaction.editReply({ content: result.message });
                return;
            }
            const config = quick.value;
            // CAPTCHA mode: answer a small math problem in a modal before the role is granted.
            if (config?.enabled && config.type === "captcha") {
                const cached = interaction.guild.members.cache.get(interaction.user.id);
                if (cached?.roles.cache.has(config.verifiedRoleId)) {
                    await interaction.reply({ content: "You are already verified!", flags: discord_js_1.MessageFlags.Ephemeral });
                    return;
                }
                const captcha = (0, verificationLogic_1.generateMathCaptcha)();
                verificationService_1.captchaStore.issue(interaction.guild.id, interaction.user.id, captcha.answer);
                const modal = new discord_js_1.ModalBuilder()
                    .setCustomId(exports.CAPTCHA_MODAL_ID)
                    .setTitle("Verification check")
                    .addComponents(new discord_js_1.ActionRowBuilder().addComponents(new discord_js_1.TextInputBuilder()
                    .setCustomId(exports.CAPTCHA_INPUT_ID)
                    .setLabel(`What is ${captcha.question}?`)
                    .setStyle(discord_js_1.TextInputStyle.Short)
                    .setMinLength(1)
                    .setMaxLength(6)
                    .setRequired(true)
                    .setPlaceholder("Type the number")));
                await interaction.showModal(modal);
                return;
            }
            await interaction.deferReply({ flags: discord_js_1.MessageFlags.Ephemeral });
            const member = await interaction.guild.members.fetch(interaction.user.id).catch(() => null);
            if (!member) {
                await interaction.editReply({ content: MEMBER_NOT_FOUND });
                return;
            }
            const result = await (0, verificationService_1.processVerification)(interaction.guild, member);
            await interaction.editReply({ content: result.message });
        },
    },
    {
        name: "verify-captcha",
        match: exports.CAPTCHA_MODAL_ID,
        async handle(interaction) {
            if (!interaction.isModalSubmit() || !interaction.guild)
                return;
            await interaction.deferReply({ flags: discord_js_1.MessageFlags.Ephemeral });
            const answer = interaction.fields.getTextInputValue(exports.CAPTCHA_INPUT_ID);
            const outcome = verificationService_1.captchaStore.check(interaction.guild.id, interaction.user.id, answer);
            if (outcome === "expired") {
                await interaction.editReply({ content: "⌛ That check expired. Press the verify button again for a new one." });
                return;
            }
            if (outcome === "wrong") {
                await interaction.editReply({ content: "❌ That answer is not right. Press the verify button to get a new question." });
                return;
            }
            if (outcome === "locked") {
                await interaction.editReply({ content: "❌ Too many wrong answers. Press the verify button to start again." });
                return;
            }
            const member = await interaction.guild.members.fetch(interaction.user.id).catch(() => null);
            if (!member) {
                await interaction.editReply({ content: MEMBER_NOT_FOUND });
                return;
            }
            const result = await (0, verificationService_1.processVerification)(interaction.guild, member);
            await interaction.editReply({ content: result.message });
        },
    },
];
