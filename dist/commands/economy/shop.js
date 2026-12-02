"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.command = exports.roleSummary = void 0;
const discord_js_1 = require("discord.js");
const economyService_1 = require("../../services/economyService");
const economyDiscord_1 = require("../../services/economyDiscord");
const economyLogic_1 = require("../../services/economyLogic");
const economyProgress_1 = require("../../services/economyProgress");
const economyShopView_1 = require("../../services/economyShopView");
const economyShopPager_1 = require("../../services/economyShopPager");
const confirmation_1 = require("../../utils/confirmation");
const shopTrade_1 = require("./lib/shopTrade");
const memberLock_1 = require("./lib/memberLock");
const ui_1 = require("./lib/ui");
const shopEdit_1 = require("./lib/shopEdit");
const beta_1 = require("./lib/beta");
var economyShopView_2 = require("../../services/economyShopView");
Object.defineProperty(exports, "roleSummary", { enumerable: true, get: function () { return economyShopView_2.roleSummary; } });
const EFFECT_CHOICES = [
    { name: "No effect", value: "none" },
    { name: "Rob shield", value: "rob_shield" },
    { name: "Work boost", value: "work_boost" },
];
const ephemeral = (interaction, content) => interaction.reply({ content, flags: discord_js_1.MessageFlags.Ephemeral, allowedMentions: economyDiscord_1.NO_PINGS });
function firstError(errors) {
    return Object.values(errors).find(Boolean) ?? "That item isn't valid.";
}
/** Send a buy/sell result: public results as a new message, private ones in place. */
async function sendTrade(interaction, r, confirmed) {
    const payload = { content: r.content ?? "", embeds: r.embed ? [r.embed] : [], allowedMentions: economyDiscord_1.NO_PINGS };
    if (confirmed) {
        // The private prompt becomes the private result; a public result is posted for everyone.
        if (r.ephemeral || !r.ok)
            return void await interaction.editReply({ ...payload, components: [] });
        await interaction.editReply({ content: "✅ Done.", embeds: [], components: [] });
        await interaction.followUp(payload);
        return;
    }
    if (interaction.deferred) {
        if (r.ok || !r.ephemeral)
            return void await interaction.editReply(payload);
        // A refusal stays private even though the reply was deferred in public.
        await interaction.deleteReply().catch(() => null);
        return void await interaction.followUp({ ...payload, flags: discord_js_1.MessageFlags.Ephemeral });
    }
    await interaction.reply({ ...payload, ...(r.ephemeral ? { flags: discord_js_1.MessageFlags.Ephemeral } : {}) });
}
exports.command = {
    data: (0, beta_1.markBeta)(new discord_js_1.SlashCommandBuilder()
        .setName("shop")
        .setDescription("Browse, buy and sell shop items with coins. Staff can add, edit and remove items.")
        .setContexts(discord_js_1.InteractionContextType.Guild)
        .addSubcommand(s => s.setName("view").setDescription("See what's for sale, a page at a time, and buy from the menu.")
        .addStringOption(o => o.setName("sort").setDescription("Order items by (default: price, low to high)")
        .addChoices(...Object.keys(economyShopView_1.SHOP_SORT_LABEL).map(v => ({ name: economyShopView_1.SHOP_SORT_LABEL[v], value: v }))))
        .addStringOption(o => o.setName("show").setDescription("Which items to list (default: all)")
        .addChoices(...Object.keys(economyShopView_1.SHOP_SHOW_LABEL).map(v => ({ name: economyShopView_1.SHOP_SHOW_LABEL[v], value: v }))))
        .addBooleanOption(o => o.setName("affordable").setDescription("Only list items you can afford right now")))
        .addSubcommand(s => s.setName("buy").setDescription("Buy an item (or several) with coins from your wallet.")
        .addStringOption(o => o.setName("item").setMaxLength(100).setDescription("Item to buy; the list shows price, stock and what you can afford").setRequired(true).setAutocomplete(true))
        .addIntegerOption(o => o.setName("quantity").setDescription(`How many to buy (default 1, up to ${shopTrade_1.MAX_TRADE_QUANTITY})`).setMinValue(1).setMaxValue(shopTrade_1.MAX_TRADE_QUANTITY).setAutocomplete(true)))
        .addSubcommand(s => s.setName("add").setDescription("Staff: add an item (Manage Server).")
        .addStringOption(o => o.setName("name").setDescription("Item name").setRequired(true).setMaxLength(economyLogic_1.SHOP_LIMITS.name))
        .addIntegerOption(o => o.setName("price").setDescription("Price in coins").setRequired(true).setMinValue(1).setMaxValue(economyLogic_1.MAX_BALANCE))
        .addStringOption(o => o.setName("description").setDescription("Short description").setMaxLength(economyLogic_1.SHOP_LIMITS.description))
        .addRoleOption(o => o.setName("role").setDescription("Role given on purchase (must be below Aegis and you)"))
        .addIntegerOption(o => o.setName("stock").setDescription("How many can be sold (blank = unlimited)").setMinValue(0).setMaxValue(economyLogic_1.SHOP_LIMITS.maxStock))
        .addIntegerOption(o => o.setName("per_user_limit").setDescription("Most each member can buy (blank = no limit)").setMinValue(1).setMaxValue(economyLogic_1.SHOP_LIMITS.maxPerUser))
        .addIntegerOption(o => o.setName("role_hours").setDescription("Role items: hours until the role is taken back (blank = permanent)").setMinValue(1).setMaxValue(economyLogic_1.SHOP_LIMITS.maxRoleHours))
        .addBooleanOption(o => o.setName("use_to_grant").setDescription("Role items: give the role on /use instead of on purchase"))
        .addStringOption(o => o.setName("effect").setDescription("Consumable effect on /use (not with a role)").addChoices(...EFFECT_CHOICES))
        .addIntegerOption(o => o.setName("effect_hours").setDescription("Effect items: how many hours it lasts").setMinValue(1).setMaxValue(economyProgress_1.EFFECT_LIMITS.maxHours))
        .addIntegerOption(o => o.setName("boost_percent").setDescription("Work boosts: extra /work pay in percent").setMinValue(1).setMaxValue(economyProgress_1.EFFECT_LIMITS.maxPercent)))
        .addSubcommand(s => s.setName("remove").setDescription("Staff: remove an item (Manage Server).")
        .addStringOption(o => o.setName("item").setMaxLength(100).setDescription("Item to remove").setRequired(true).setAutocomplete(true)))
        .addSubcommand(s => s.setName("edit").setDescription("Staff: change an item (Manage Server).")
        .addStringOption(o => o.setName("item").setMaxLength(100).setDescription("Item to change").setRequired(true).setAutocomplete(true))
        .addStringOption(o => o.setName("name").setDescription("New name").setMaxLength(economyLogic_1.SHOP_LIMITS.name))
        .addIntegerOption(o => o.setName("price").setDescription("New price").setMinValue(1).setMaxValue(economyLogic_1.MAX_BALANCE))
        .addStringOption(o => o.setName("description").setDescription("New description (\"-\" clears it)").setMaxLength(economyLogic_1.SHOP_LIMITS.description))
        .addRoleOption(o => o.setName("role").setDescription("New role to give"))
        .addBooleanOption(o => o.setName("clear_role").setDescription("Stop giving a role"))
        .addIntegerOption(o => o.setName("stock").setDescription("New stock").setMinValue(0).setMaxValue(economyLogic_1.SHOP_LIMITS.maxStock))
        .addBooleanOption(o => o.setName("unlimited").setDescription("Make stock unlimited"))
        .addIntegerOption(o => o.setName("per_user_limit").setDescription("New per-member limit").setMinValue(1).setMaxValue(economyLogic_1.SHOP_LIMITS.maxPerUser))
        .addBooleanOption(o => o.setName("no_user_limit").setDescription("Remove the per-member limit"))
        .addIntegerOption(o => o.setName("role_hours").setDescription("New role duration in hours").setMinValue(1).setMaxValue(economyLogic_1.SHOP_LIMITS.maxRoleHours))
        .addBooleanOption(o => o.setName("permanent_role").setDescription("Make the role permanent"))
        .addBooleanOption(o => o.setName("use_to_grant").setDescription("Give the role on /use (true) or on purchase (false)"))
        .addStringOption(o => o.setName("effect").setDescription("New effect on /use (No effect clears it)").addChoices(...EFFECT_CHOICES))
        .addIntegerOption(o => o.setName("effect_hours").setDescription("New effect length in hours").setMinValue(1).setMaxValue(economyProgress_1.EFFECT_LIMITS.maxHours))
        .addIntegerOption(o => o.setName("boost_percent").setDescription("New work boost percent").setMinValue(1).setMaxValue(economyProgress_1.EFFECT_LIMITS.maxPercent)))
        .addSubcommand(s => s.setName("sell").setDescription("Sell items from your inventory back to the shop at a reduced rate.")
        .addStringOption(o => o.setName("item").setMaxLength(100).setDescription("Item to sell, from your inventory").setRequired(true).setAutocomplete(true))
        .addIntegerOption(o => o.setName("quantity").setDescription(`How many to sell (default 1, up to ${shopTrade_1.MAX_TRADE_QUANTITY})`).setMinValue(1).setMaxValue(shopTrade_1.MAX_TRADE_QUANTITY).setAutocomplete(true)))),
    category: "economy",
    guildOnly: true,
    // Used by subcommands, buttons or background work; requested on the invite, checked where used.
    featurePermissions: [discord_js_1.PermissionFlagsBits.ManageRoles],
    async execute(interaction) {
        const sub = interaction.options.getSubcommand();
        const staff = sub === "add" || sub === "remove" || sub === "edit";
        if (staff && !interaction.memberPermissions?.has(discord_js_1.PermissionFlagsBits.ManageGuild)) {
            return ephemeral(interaction, "❌ Managing the shop needs the **Manage Server** permission.");
        }
        const cfg = staff ? await (0, economyService_1.economy)().config(interaction.guildId) : await (0, economyDiscord_1.economyGate)(interaction);
        if (!cfg)
            return;
        const guild = interaction.guild;
        const svc = (0, economyService_1.economy)();
        if (sub === "view") {
            const sortRaw = interaction.options.getString("sort");
            const showRaw = interaction.options.getString("show");
            return (0, economyShopPager_1.runShopView)(interaction, cfg, {
                sort: (0, economyShopView_1.isShopSort)(sortRaw) ? sortRaw : "price_asc",
                show: interaction.options.getBoolean("affordable") ? "affordable" : (0, economyShopView_1.isShopShow)(showRaw) ? showRaw : "all",
            });
        }
        if (sub === "buy") {
            const quantity = interaction.options.getInteger("quantity") ?? 1;
            const [item, acct] = await Promise.all([svc.item(guild.id, interaction.options.getString("item", true)), svc.balance(guild.id, interaction.user.id)]);
            const plan = (0, shopTrade_1.planBuy)(cfg, item, quantity, acct);
            if (!plan.ok)
                return ephemeral(interaction, plan.content);
            // Several units at once, for a large total, ask first like a large /pay does.
            let confirmed = false;
            if (plan.quantity > 1 && (0, economyLogic_1.needsPayConfirmation)(plan.total, cfg)) {
                const answer = await (0, confirmation_1.requestConfirmation)(interaction, {
                    content: `Buy **${plan.quantity}× ${plan.item.name}** for ${(0, economyLogic_1.formatCoins)(cfg, plan.total)}? You'll have ${(0, economyLogic_1.formatCoins)(cfg, plan.wallet - plan.total)} left.`,
                    confirmLabel: `Buy ${plan.quantity}`,
                });
                if (answer !== "confirmed")
                    return;
                confirmed = true;
            }
            else if (plan.quantity > 1) {
                await interaction.deferReply();
            }
            const r = await (0, memberLock_1.withMemberLock)(guild.id, interaction.user.id, () => (0, shopTrade_1.buyPlanned)(guild, interaction.user.id, interaction.channelId, cfg, plan));
            if (!r.ok)
                return sendTrade(interaction, { ok: false, ephemeral: true, content: ui_1.STILL_RUNNING }, confirmed);
            return sendTrade(interaction, r.value, confirmed);
        }
        if (sub === "sell") {
            const quantity = interaction.options.getInteger("quantity") ?? 1;
            const r = await (0, memberLock_1.withMemberLock)(guild.id, interaction.user.id, () => (0, shopTrade_1.sellMany)(guild.id, interaction.user.id, interaction.options.getString("item", true), quantity, cfg));
            if (!r.ok)
                return ephemeral(interaction, ui_1.STILL_RUNNING);
            return sendTrade(interaction, r.value, false);
        }
        if (sub === "add") {
            const role = interaction.options.getRole("role");
            if (role) {
                const refusal = await (0, economyDiscord_1.shopRoleRefusal)(guild, role.id, interaction.user.id);
                if (refusal)
                    return ephemeral(interaction, `❌ ${refusal}`);
            }
            const r = await svc.addItem(guild.id, {
                name: interaction.options.getString("name", true),
                price: interaction.options.getInteger("price", true),
                description: interaction.options.getString("description") ?? "",
                roleId: role?.id ?? null,
                stock: interaction.options.getInteger("stock"),
                perUserLimit: interaction.options.getInteger("per_user_limit"),
                roleDurationHours: interaction.options.getInteger("role_hours"),
                useToGrant: interaction.options.getBoolean("use_to_grant") ?? false,
                effect: interaction.options.getString("effect"),
                effectHours: interaction.options.getInteger("effect_hours"),
                effectPercent: interaction.options.getInteger("boost_percent"),
            });
            if (!r.ok)
                return ephemeral(interaction, `❌ ${firstError(r.errors)}`);
            return ephemeral(interaction, `✅ Added **${r.value.name}** for ${(0, economyLogic_1.formatCoins)(cfg, r.value.price)}.${cfg.enabled ? "" : " The economy is off, so members can't buy it until you run `/economy toggle`."}`);
        }
        const itemId = interaction.options.getString("item", true);
        const item = await svc.item(guild.id, itemId);
        if (!item)
            return ephemeral(interaction, "❌ That item isn't in the shop. Pick one from the list.");
        if (sub === "remove") {
            const answer = await (0, confirmation_1.requestConfirmation)(interaction, { content: `Remove **${item.name}** (${(0, economyLogic_1.formatCoins)(cfg, item.price)}) from the shop? Members who bought it keep it.`, confirmLabel: "Remove item" });
            if (answer !== "confirmed")
                return;
            const removed = await svc.removeItem(guild.id, item.id);
            return (0, ui_1.sayPrivately)(interaction, removed ? `🗑️ Removed **${item.name}**. Members who bought it keep it.` : "❌ That item was already removed.");
        }
        // edit
        const conflict = (0, shopEdit_1.editConflict)({
            role: interaction.options.getRole("role") !== null, clearRole: interaction.options.getBoolean("clear_role") === true,
            stock: interaction.options.getInteger("stock") !== null, unlimited: interaction.options.getBoolean("unlimited") === true,
            perUser: interaction.options.getInteger("per_user_limit") !== null, noUserLimit: interaction.options.getBoolean("no_user_limit") === true,
            roleHours: interaction.options.getInteger("role_hours") !== null, permanentRole: interaction.options.getBoolean("permanent_role") === true,
            changes: interaction.options.data[0]?.options?.filter(o => o.name !== "item").length ?? 0,
        });
        if (conflict)
            return ephemeral(interaction, `❌ ${conflict}`);
        const role = interaction.options.getRole("role");
        if (role) {
            const refusal = await (0, economyDiscord_1.shopRoleRefusal)(guild, role.id, interaction.user.id);
            if (refusal)
                return ephemeral(interaction, `❌ ${refusal}`);
        }
        const description = interaction.options.getString("description");
        const roleId = interaction.options.getBoolean("clear_role") ? null : role?.id ?? item.roleId;
        const effectRaw = interaction.options.getString("effect");
        const effect = effectRaw === "none" ? null : (0, economyProgress_1.isItemEffect)(effectRaw) ? effectRaw : item.effect;
        const r = await svc.editItem(guild.id, item.id, {
            effect,
            effectHours: effect ? interaction.options.getInteger("effect_hours") ?? item.effectHours : null,
            effectPercent: effect === "work_boost" ? interaction.options.getInteger("boost_percent") ?? item.effectPercent : null,
            name: interaction.options.getString("name") ?? item.name,
            price: interaction.options.getInteger("price") ?? item.price,
            description: description === "-" ? "" : description ?? item.description,
            roleId,
            stock: interaction.options.getBoolean("unlimited") ? null : interaction.options.getInteger("stock") ?? item.stock,
            perUserLimit: interaction.options.getBoolean("no_user_limit") ? null : interaction.options.getInteger("per_user_limit") ?? item.perUserLimit,
            roleDurationHours: !roleId || interaction.options.getBoolean("permanent_role") ? null : interaction.options.getInteger("role_hours") ?? item.roleDurationHours,
            useToGrant: interaction.options.getBoolean("use_to_grant") ?? item.useToGrant,
        });
        if (!r.ok)
            return ephemeral(interaction, `❌ ${firstError(r.errors)}`);
        return ephemeral(interaction, `✅ Updated.\n${(0, economyShopView_1.shopItemLine)(cfg, r.value)}`);
    },
    async autocomplete(interaction) {
        const sub = interaction.options.getSubcommand();
        const focused = interaction.options.getFocused(true).name;
        if (focused === "quantity")
            return (0, shopTrade_1.quantityAutocomplete)(interaction, sub === "sell" ? "sell" : "buy");
        if (sub === "sell")
            return (0, economyDiscord_1.inventoryAutocomplete)(interaction);
        if (sub === "buy")
            return (0, shopTrade_1.buyItemAutocomplete)(interaction);
        await (0, economyDiscord_1.shopItemAutocomplete)(interaction);
    },
};
exports.default = exports.command;
