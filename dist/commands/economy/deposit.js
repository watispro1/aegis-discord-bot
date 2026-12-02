"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.command = void 0;
const discord_js_1 = require("discord.js");
const bank_1 = require("./lib/bank");
const beta_1 = require("./lib/beta");
exports.command = {
    data: (0, beta_1.markBeta)(new discord_js_1.SlashCommandBuilder()
        .setName("deposit")
        .setDescription("Move coins from your wallet into your bank, where /rob and /crime fines can't reach them.")
        .setContexts(discord_js_1.InteractionContextType.Guild)
        .addStringOption(o => o.setName("amount").setDescription("How much: a number (1500, 2.5k), all or half of your wallet").setRequired(true).setMaxLength(20).setAutocomplete(true))),
    category: "economy",
    guildOnly: true,
    cooldownMs: 2000,
    async execute(interaction) {
        await (0, bank_1.runBank)(interaction, "deposit");
    },
    async autocomplete(interaction) {
        await (0, bank_1.bankAutocomplete)(interaction, "deposit");
    },
};
exports.default = exports.command;
