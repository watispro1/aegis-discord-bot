"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.command = void 0;
exports.useChoiceLabel = useChoiceLabel;
exports.isUsable = isUsable;
const discord_js_1 = require("discord.js");
const economyService_1 = require("../../services/economyService");
const economyDiscord_1 = require("../../services/economyDiscord");
const economyItemActions_1 = require("../../services/economyItemActions");
const autocomplete_1 = require("../../utils/autocomplete");
const memberLock_1 = require("./lib/memberLock");
const ui_1 = require("./lib/ui");
const beta_1 = require("./lib/beta");
/** What using an item does, for its autocomplete label. Pure, for tests. */
function useChoiceLabel(row, item) {
    const what = !item ? "no longer in the shop"
        : item.effect === "rob_shield" ? `rob shield ${item.effectHours ?? "?"}h`
            : item.effect === "work_boost" ? `+${item.effectPercent ?? "?"}% work pay ${item.effectHours ?? "?"}h`
                : item.roleId && item.useToGrant ? `role${item.roleDurationHours ? ` for ${item.roleDurationHours}h` : ""}`
                    : "can't be used";
    return `${row.name}${row.quantity > 1 ? ` ×${row.quantity}` : ""} · ${what}`;
}
/** Whether /use can do anything with an item. */
function isUsable(item) {
    return Boolean(item && (item.effect || (item.roleId && item.useToGrant)));
}
exports.command = {
    data: (0, beta_1.markBeta)(new discord_js_1.SlashCommandBuilder()
        .setName("use")
        .setDescription("Use an item from your inventory, such as a role pass, rob shield or work boost.")
        .setContexts(discord_js_1.InteractionContextType.Guild)
        .addStringOption(o => o.setName("item").setMaxLength(100).setDescription("Item to use; the list shows only items that do something").setRequired(true).setAutocomplete(true))),
    category: "economy",
    guildOnly: true,
    cooldownMs: 3000,
    // Role items hand out roles; checked (with the role's position) when used.
    featurePermissions: [discord_js_1.PermissionFlagsBits.ManageRoles],
    async execute(interaction) {
        if (!(await (0, economyDiscord_1.economyGate)(interaction)))
            return;
        const guild = interaction.guild;
        const itemId = interaction.options.getString("item", true);
        const locked = await (0, memberLock_1.withMemberLock)(guild.id, interaction.user.id, () => (0, economyItemActions_1.useAction)(guild, interaction.user.id, interaction.channelId, itemId));
        if (!locked.ok)
            return interaction.reply({ content: ui_1.STILL_RUNNING, flags: discord_js_1.MessageFlags.Ephemeral });
        const r = locked.value;
        await interaction.reply({ content: r.content, ...(r.ephemeral ? { flags: discord_js_1.MessageFlags.Ephemeral } : {}), allowedMentions: economyDiscord_1.NO_PINGS });
    },
    async autocomplete(interaction) {
        const guildId = interaction.guildId;
        if (!guildId)
            return interaction.respond([]);
        const [rows, items] = await Promise.all([
            (0, economyService_1.economy)().inventory(guildId, interaction.user.id).catch(() => null),
            (0, economyService_1.economy)().items(guildId).catch(() => null),
        ]);
        // If either lookup failed, fall back to the plain inventory list.
        if (!rows || !items)
            return (0, economyDiscord_1.inventoryAutocomplete)(interaction);
        const byId = new Map(items.map(i => [i.id, i]));
        const usable = rows.filter(r => isUsable(byId.get(r.itemId)));
        const choices = (0, autocomplete_1.rankChoices)(usable.map(r => ({ name: useChoiceLabel(r, byId.get(r.itemId)), value: r.itemId })), String(interaction.options.getFocused() ?? ""));
        await interaction.respond(choices.length || usable.length ? choices : [{ name: "You have no usable items. Browse /shop view", value: "none" }]).catch(() => undefined);
    },
};
exports.default = exports.command;
