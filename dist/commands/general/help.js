"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.command = exports.HELP_HUB_IDLE_MS = void 0;
exports.newHereLine = newHereLine;
const collectorGuard_1 = require("../../utils/collectorGuard");
const discord_js_1 = require("discord.js");
const embedStyle_1 = require("../../utils/embedStyle");
const loader_1 = require("../loader");
const commandAccess_1 = require("../../services/commandAccess");
const links_1 = require("../../config/links");
const contextMenus_1 = require("../contextMenus");
const premium_1 = require("../../services/premium");
const premium_2 = require("../../config/premium");
const helpFormat_1 = require("../../services/helpFormat");
const helpNav_1 = require("../shared/helpNav");
/** How long the hub's menu and buttons keep working after the last press. */
exports.HELP_HUB_IDLE_MS = 300_000;
const SELECT_ID = "help_category_select";
/** Commands the invoking member is allowed to run where /help was used. */
function visibleCommands(interaction) {
    const inGuild = interaction.inGuild();
    const memberPermissions = interaction.memberPermissions?.bitfield ?? null;
    return Array.from(loader_1.commands.values()).filter(cmd => {
        const json = cmd.data.toJSON();
        let userPermissions;
        try {
            userPermissions = cmd.userPermissions?.length ? discord_js_1.PermissionsBitField.resolve(cmd.userPermissions) : undefined;
        }
        catch {
            userPermissions = undefined;
        }
        if (cmd.visibleTo && !cmd.visibleTo(memberPermissions, inGuild))
            return false;
        return (0, commandAccess_1.canUseCommand)({
            guildOnly: cmd.guildOnly,
            userPermissions,
            defaultMemberPermissions: json.default_member_permissions ?? null,
            dmPermission: json.dm_permission ?? null,
        }, { inGuild, memberPermissions });
    });
}
/** Where a first-time user should go next, naming only commands they can run here. */
function newHereLine(inGuild, visibleNames) {
    if (!inGuild)
        return "Add me to a server with **Add Aegis**, then run `/help` there. In a server, `/dashboard` shows an overview.";
    const starters = ["setup", "dashboard", "diagnostics"].filter(n => visibleNames.has(n)).map(n => `\`/${n}\``);
    const lead = starters.length ? `Try ${starters.join(" or ")}` : "Ask a server admin to set me up";
    return `${lead}, or open the web dashboard with the button below. @mention me any time for a quick start.`;
}
/** "🛠️ General" → "General"; the Apps page and Home have their own names. */
function pageName(page) {
    if (page === "all")
        return "Home";
    if (page === helpFormat_1.APPS_PAGE)
        return "Apps";
    return (helpFormat_1.CATEGORIES[page] ?? page).replace(/^\S+\s/, "");
}
function linkRow() {
    return new discord_js_1.ActionRowBuilder().addComponents(new discord_js_1.ButtonBuilder().setLabel("Web Catalog").setStyle(discord_js_1.ButtonStyle.Link).setURL((0, links_1.siteUrl)("/commands")).setEmoji("📋"), new discord_js_1.ButtonBuilder().setLabel("Documentation").setStyle(discord_js_1.ButtonStyle.Link).setURL((0, links_1.docsUrl)()).setEmoji("📖"), new discord_js_1.ButtonBuilder().setLabel("Status").setStyle(discord_js_1.ButtonStyle.Link).setURL((0, links_1.siteUrl)("/status")).setEmoji("📊"), new discord_js_1.ButtonBuilder().setLabel("Add Aegis").setStyle(discord_js_1.ButtonStyle.Link).setURL((0, links_1.inviteUrl)()).setEmoji("➕"), new discord_js_1.ButtonBuilder().setLabel("Support").setStyle(discord_js_1.ButtonStyle.Link).setURL((0, links_1.supportServerUrl)()).setEmoji("💬"));
}
/** The category hub: Home, one page per category (split when long), and Apps. */
function createHub(interaction, allCmds, premium = false) {
    const visibleNames = new Set(allCmds.map(c => c.data.name));
    const categories = loader_1.COMMAND_CATEGORIES.filter(cat => allCmds.some(c => c.category === cat));
    const order = (0, helpNav_1.helpPageOrder)(categories, helpFormat_1.APPS_PAGE);
    const tip = "Pick a category below, or step through them with ◀ ▶ · /help command:<name> for details";
    const pagesFor = (category) => (0, helpNav_1.helpCategoryPages)(allCmds
        .filter(c => c.category === category)
        .map(c => {
        const access = (0, helpFormat_1.accessLabel)(c);
        return `**/${c.data.name}** — ${c.data.description}${access ? `\n> 🔒 ${access}` : ""}`;
    }));
    const embedFor = (category, page) => {
        if (!category || category === "all") {
            return { pages: 1, embed: new discord_js_1.EmbedBuilder()
                    .setColor(embedStyle_1.COLORS.brand)
                    .setTitle(premium ? `🛡️ Aegis — Command Hub · ${premium_2.PREMIUM_BADGE}` : "🛡️ Aegis — Command Hub")
                    .setDescription(`Select a category from the dropdown below, or use ◀ ▶ to step through them.\n\n` +
                    `💡 *Tip: Type \`/help command:name\` (e.g. \`/help command:warn\`) for detailed options & permission rules.*`)
                    .addFields({ name: "📊 Your Commands", value: `**${allCmds.length}** of ${loader_1.commands.size} commands are available to you, across ${categories.length} categories`, inline: false }, { name: "⚡ Quick Start", value: "• `/help` — Browse available commands & permission requirements\n• `/diagnostics` — Audit server configuration and bot permissions\n• `/warn` — Issue warnings with automatic auto-escalation\n• `/logging channel` — Configure audit logging\n• `/dashboard` — Manage your server from the web", inline: false }, { name: "🖱️ Apps (right-click)", value: (0, helpFormat_1.appsSectionText)(contextMenus_1.contextMenus.values(), interaction.inGuild()), inline: false }, { name: "🚀 New here?", value: newHereLine(interaction.inGuild(), visibleNames), inline: false })
                    .setFooter((0, embedStyle_1.footer)(tip))
                    .setTimestamp() };
        }
        if (category === helpFormat_1.APPS_PAGE) {
            return { pages: 1, embed: new discord_js_1.EmbedBuilder()
                    .setColor(embedStyle_1.COLORS.brand)
                    .setTitle(`🖱️ Apps — right-click commands (${contextMenus_1.contextMenus.size})`)
                    .setDescription((0, helpFormat_1.appsSectionText)(contextMenus_1.contextMenus.values(), interaction.inGuild()) +
                    "\n\nOn desktop, right-click a member or message and open **Apps**. On mobile, long-press it, then tap **Apps**.")
                    .setFooter((0, embedStyle_1.footer)(tip))
                    .setTimestamp() };
        }
        const label = helpFormat_1.CATEGORIES[category] ?? category;
        const count = allCmds.filter(c => c.category === category).length;
        const pages = pagesFor(category);
        const shown = Math.min(Math.max(0, page), pages.length - 1);
        return { pages: pages.length, embed: new discord_js_1.EmbedBuilder()
                .setColor(embedStyle_1.COLORS.brand)
                .setTitle(`${label} Commands (${count})`)
                .setDescription(pages[shown] || "No commands you can use in this category.")
                .setFooter((0, embedStyle_1.footer)(`${helpFormat_1.CATEGORY_NOTES[category] ? `${helpFormat_1.CATEGORY_NOTES[category]}\n` : ""}${pages.length > 1 ? `Page ${shown + 1}/${pages.length} · ` : ""}${tip}`))
                .setTimestamp() };
    };
    const selectRow = (current) => new discord_js_1.ActionRowBuilder().addComponents(new discord_js_1.StringSelectMenuBuilder()
        .setCustomId(SELECT_ID)
        .setPlaceholder("Select a command category...")
        .addOptions({ label: "Home", description: "Return to the main help menu", value: "all", emoji: "🏠", default: current === "all" }, ...categories.slice(0, 23).map(cat => ({
        label: pageName(cat),
        description: `View ${pageName(cat)} commands`,
        value: cat,
        emoji: helpFormat_1.CATEGORY_ICONS[cat] ?? "•",
        default: current === cat,
    })), { label: "Apps", description: "Right-click commands on members and messages", value: helpFormat_1.APPS_PAGE, emoji: "🖱️", default: current === helpFormat_1.APPS_PAGE }));
    /** Everything the hub message shows for one page. */
    const render = (view, page) => {
        const { embed, pages } = embedFor(view, page);
        const labels = (0, helpNav_1.neighbourLabels)(order, view, pageName);
        return {
            embeds: [embed],
            components: [selectRow(view), (0, helpNav_1.helpNavRow)({ prevLabel: labels.prev, nextLabel: labels.next, onHome: view === "all" || !order.includes(view), page, pages }), linkRow()],
        };
    };
    /** Move the hub after a menu pick or button press; returns the new state. */
    const step = (state, i) => {
        switch (i.customId) {
            case SELECT_ID: return { view: i.values?.[0] ?? "all", page: 0 };
            case helpNav_1.HELP_NAV_IDS.prev: return { view: (0, helpNav_1.stepHelpPage)(order, state.view, -1), page: 0 };
            case helpNav_1.HELP_NAV_IDS.next: return { view: (0, helpNav_1.stepHelpPage)(order, state.view, 1), page: 0 };
            case helpNav_1.HELP_NAV_IDS.home: return { view: "all", page: 0 };
            case helpNav_1.HELP_NAV_IDS.more: return { view: state.view, page: (state.page + 1) % Math.max(1, embedFor(state.view, 0).pages) };
            default: return state;
        }
    };
    return { render, step };
}
/** Keep the hub's menu and buttons working on `message` until it idles out. */
function runHub(interaction, message, hub, start, browseView) {
    let state = start;
    const collector = message.createMessageComponentCollector({
        idle: exports.HELP_HUB_IDLE_MS,
        filter: (i) => i.user.id === interaction.user.id && i.customId.startsWith("help_"),
    });
    collector.on("collect", (i) => (0, collectorGuard_1.guardCollect)("help", i, async () => {
        state = i.customId === helpNav_1.HELP_NAV_IDS.browse && browseView ? { view: browseView, page: 0 } : hub.step(state, i);
        await i.update(hub.render(state.view, state.page));
    }));
    collector.on("end", async () => {
        await interaction.editReply({ components: [linkRow()] }).catch(() => undefined);
    });
}
exports.command = {
    data: new discord_js_1.SlashCommandBuilder()
        .setName("help")
        .setDescription("Browse the commands you can use, or search for one.")
        .addStringOption(opt => opt.setName("command").setDescription("Search commands by name, description or subcommand (e.g. warn, transcript)").setAutocomplete(true).setRequired(false).setMaxLength(100))
        // Usable in servers and in DMs with Aegis, by anyone (no default member permissions).
        .setContexts(discord_js_1.InteractionContextType.Guild, discord_js_1.InteractionContextType.BotDM),
    botPermissions: [discord_js_1.PermissionFlagsBits.EmbedLinks],
    execute: async (interaction) => {
        const targetCommandName = interaction.options.getString("command")?.toLowerCase().trim();
        // Only commands this member can actually use here.
        const allCmds = visibleCommands(interaction);
        const visibleNames = new Set(allCmds.map(c => c.data.name));
        const hub = createHub(interaction, allCmds, interaction.inGuild() ? await (0, premium_1.isPremiumQuick)(interaction.guildId) : false);
        // Specific command lookup
        if (targetCommandName) {
            const cleanName = targetCommandName.replace(/^\//, "").split(/\s+/)[0] ?? "";
            let foundCmd = visibleNames.has(cleanName) ? loader_1.commands.get(cleanName) : undefined;
            if (!foundCmd) {
                // Free text that was not picked from autocomplete: use the best search match.
                const best = (0, commandAccess_1.searchCommands)(allCmds.map(c => ({ name: c.data.name, description: c.data.description, category: c.category ?? "general", subcommands: (0, helpFormat_1.subcommandNames)(c) })), targetCommandName.replace(/^\//, ""), 1)[0];
                foundCmd = best ? loader_1.commands.get(best.name) : undefined;
            }
            if (!foundCmd) {
                await interaction.reply({
                    content: `❌ No command you can use matches \`${(0, helpFormat_1.truncate)(targetCommandName.replace(/`/g, ""), 60)}\`. Use \`/help\` to browse the commands available to you.`,
                    flags: discord_js_1.MessageFlags.Ephemeral,
                });
                return;
            }
            const json = foundCmd.data.toJSON();
            const userPerms = (0, helpFormat_1.formatPermissions)(foundCmd.userPermissions);
            const botPerms = (foundCmd.botPermissions?.length ? (0, helpFormat_1.formatPermissions)(foundCmd.botPermissions) : "Send Messages") +
                (foundCmd.featurePermissions?.length ? `\nSome parts also use: ${(0, helpFormat_1.formatPermissions)(foundCmd.featurePermissions)}` : "");
            const shownName = json.name;
            const subcommands = json.options?.filter((o) => o.type === 1 || o.type === 2) ?? [];
            const normalOptions = json.options?.filter((o) => o.type !== 1 && o.type !== 2) ?? [];
            const optionsList = normalOptions.length > 0
                ? (0, helpFormat_1.truncate)(normalOptions.map((o) => `• \`${o.name}\`${o.required ? " *(required)*" : ""}: ${o.description}`).join("\n"))
                : (subcommands.length > 0 ? "*See subcommands below*" : "None");
            const subcommandsList = subcommands.length > 0
                ? (0, helpFormat_1.truncate)(subcommands.map((s) => `• \`/${shownName} ${s.name}\`: ${s.description}`).join("\n"))
                : "None";
            const category = foundCmd.category ?? "general";
            const categoryIcon = helpFormat_1.CATEGORY_ICONS[category] ?? "🌐";
            const detailEmbed = new discord_js_1.EmbedBuilder()
                .setColor(embedStyle_1.COLORS.brand)
                .setTitle(`${categoryIcon} Command: /${json.name}`)
                .setDescription(json.description || "No description available.")
                .addFields({ name: "📁 Category", value: (0, helpFormat_1.categoryFieldLabel)(category), inline: true }, { name: "👤 Required User Permissions", value: userPerms, inline: true }, { name: "🤖 Required Bot Permissions", value: botPerms, inline: true }, { name: "⏱️ Cooldown", value: (0, helpFormat_1.formatCooldown)(foundCmd.displayCooldownMs ?? foundCmd.cooldownMs), inline: true }, { name: "⚙️ Options", value: optionsList, inline: false }, { name: "🔀 Subcommands", value: subcommandsList, inline: false }, { name: "💡 Usage Example", value: `\`${(0, helpNav_1.usageExample)(shownName, (json.options ?? []))}\``, inline: false })
                .setFooter((0, embedStyle_1.footer)("Command manual · /help command:<name>"))
                .setTimestamp();
            const cmdButtons = new discord_js_1.ActionRowBuilder().addComponents(new discord_js_1.ButtonBuilder().setLabel("View on Web").setStyle(discord_js_1.ButtonStyle.Link).setURL((0, links_1.commandUrl)(shownName)).setEmoji("🌐"), new discord_js_1.ButtonBuilder().setLabel("Category docs").setStyle(discord_js_1.ButtonStyle.Link).setURL((0, helpFormat_1.categoryDocsUrl)(foundCmd.category)).setEmoji("📖"), new discord_js_1.ButtonBuilder().setLabel("Add Aegis").setStyle(discord_js_1.ButtonStyle.Link).setURL((0, links_1.inviteUrl)()).setEmoji("➕"), new discord_js_1.ButtonBuilder().setLabel("Support Server").setStyle(discord_js_1.ButtonStyle.Link).setURL((0, links_1.supportServerUrl)()).setEmoji("💬"));
            // Jump from the manual into the hub, on this command's category.
            const browseRow = new discord_js_1.ActionRowBuilder().addComponents(new discord_js_1.ButtonBuilder().setCustomId(helpNav_1.HELP_NAV_IDS.browse).setLabel(`More ${pageName(category)} commands`).setStyle(discord_js_1.ButtonStyle.Primary).setEmoji(categoryIcon), new discord_js_1.ButtonBuilder().setCustomId(helpNav_1.HELP_NAV_IDS.home).setLabel("All categories").setStyle(discord_js_1.ButtonStyle.Secondary).setEmoji("🏠"));
            const sent = await interaction.reply({ embeds: [detailEmbed], components: [browseRow, cmdButtons], flags: discord_js_1.MessageFlags.Ephemeral, fetchReply: true });
            if (sent && typeof sent.createMessageComponentCollector === "function")
                runHub(interaction, sent, hub, { view: "all", page: 0 }, category);
            return;
        }
        // Interactive category hub
        const sent = await interaction.reply({
            ...hub.render("all", 0),
            flags: discord_js_1.MessageFlags.Ephemeral,
            fetchReply: true,
        });
        runHub(interaction, sent, hub, { view: "all", page: 0 });
    },
    async autocomplete(interaction) {
        const focused = interaction.options.getFocused();
        const ranked = (0, commandAccess_1.searchCommands)(visibleCommands(interaction).map(command => ({
            name: command.data.name,
            description: command.data.description,
            category: command.category ?? "general",
            subcommands: (0, helpFormat_1.subcommandNames)(command),
        })), focused, 25);
        await interaction.respond(ranked.map(command => ({
            name: `/${command.name} — ${command.description}`.slice(0, 100),
            value: command.name,
        })));
    },
};
exports.default = exports.command;
