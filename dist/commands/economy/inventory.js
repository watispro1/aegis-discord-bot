"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.command = void 0;
const discord_js_1 = require("discord.js");
const economyDiscord_1 = require("../../services/economyDiscord");
const economyInventoryView_1 = require("../../services/economyInventoryView");
const beta_1 = require("./lib/beta");
exports.command = {
    data: (0, beta_1.markBeta)(new discord_js_1.SlashCommandBuilder()
        .setName("inventory")
        .setDescription("Items you (or another member) own and what they sell for. Use or sell them from the menus.")
        .setContexts(discord_js_1.InteractionContextType.Guild)
        .addUserOption(o => o.setName("user").setDescription("Whose inventory to show (default: you)"))),
    category: "economy",
    guildOnly: true,
    async execute(interaction) {
        const cfg = await (0, economyDiscord_1.economyGate)(interaction);
        if (!cfg)
            return;
        const user = interaction.options.getUser("user") ?? interaction.user;
        if (user.bot)
            return interaction.reply({ content: "🤖 Bots don't have inventories.", flags: discord_js_1.MessageFlags.Ephemeral });
        await (0, economyInventoryView_1.runInventory)(interaction, cfg, user);
    },
};
exports.default = exports.command;
