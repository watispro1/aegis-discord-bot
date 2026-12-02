"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.command = exports.ABOUT_VIEWS = void 0;
exports.aboutView = aboutView;
const collectorGuard_1 = require("../../utils/collectorGuard");
const discord_js_1 = require("discord.js");
const version_1 = require("../../version");
const links_1 = require("../../config/links");
const mongoose_1 = __importDefault(require("mongoose"));
const channels_1 = require("../../utils/channels");
const statusMonitor_1 = require("../../services/statusMonitor");
const embedStyle_1 = require("../../utils/embedStyle");
const componentOwner_1 = require("../shared/componentOwner");
exports.ABOUT_VIEWS = ["overview", "runtime", "network", "database"];
/** A view picked in the menu, or the overview for anything else. Pure. */
function aboutView(value) {
    return exports.ABOUT_VIEWS.includes(value ?? "") ? value : "overview";
}
/** Formats a millisecond uptime into a human-readable string. */
function fmtUptime(ms) {
    const s = Math.max(0, Math.floor(ms / 1000));
    const d = Math.floor(s / 86400);
    const h = Math.floor((s % 86400) / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = s % 60;
    if (d > 0)
        return `${d}d ${h}h ${m}m ${sec}s`;
    if (h > 0)
        return `${h}h ${m}m ${sec}s`;
    return `${m}m ${sec}s`;
}
/** Returns a coloured status label and emoji for a given ping. */
function pingStatus(ping, online) {
    if (!online)
        return { label: "Offline", emoji: "🔴", colour: discord_js_1.Colors.Red };
    if (ping === 0)
        return { label: "Connecting", emoji: "🟡", colour: discord_js_1.Colors.Yellow };
    if (ping < 100)
        return { label: "Excellent", emoji: "🟢", colour: discord_js_1.Colors.Green };
    if (ping < 200)
        return { label: "Good", emoji: "🟢", colour: discord_js_1.Colors.Green };
    if (ping < 350)
        return { label: "Degraded", emoji: "🟡", colour: discord_js_1.Colors.Yellow };
    return { label: "Unstable", emoji: "🔴", colour: discord_js_1.Colors.Red };
}
/** Memory usage formatted to MB. */
function memMB(bytes) {
    return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
exports.command = {
    data: new discord_js_1.SlashCommandBuilder()
        .setName("about")
        .setDescription("About Aegis: version, uptime, servers, memory and database health.")
        .addStringOption(o => o.setName("view").setDescription("Which page to open first (default: overview)").setRequired(false)
        .addChoices({ name: "System overview", value: "overview" }, { name: "Runtime telemetry", value: "runtime" }, { name: "Network & servers", value: "network" }, { name: "Database diagnostics", value: "database" }))
        .addBooleanOption(o => o.setName("private").setDescription("Only you can see the reply (default: false)").setRequired(false)),
    botPermissions: ["EmbedLinks"],
    execute: async (interaction) => {
        const client = interaction.client;
        const buildOverviewEmbed = () => {
            const mem = process.memoryUsage();
            const upMs = client.uptime ?? 0;
            const ping = Math.round(client.ws.ping);
            const { label: pingLabel, emoji: pingEmoji, colour } = pingStatus(ping, client.isReady());
            const dbState = mongoose_1.default.connection.readyState === 1 ? "🟢 Connected" : "🔴 Disconnected";
            const totalMembers = client.guilds.cache.reduce((acc, g) => acc + (g.memberCount ?? 0), 0);
            return new discord_js_1.EmbedBuilder()
                .setColor(colour)
                .setAuthor({ name: `Aegis v${version_1.VERSION}`, iconURL: client.user?.displayAvatarURL({ size: 256 }) })
                .setTitle("🛡️ Aegis — System Overview")
                .setDescription(`> A high-performance Discord moderation bot featuring interactive tickets, anti-raid verification, button role panels, real-time AutoMod, giveaways, suggestion systems, and a full moderation suite.\n\n` +
                `**Status:** ${pingEmoji} **${pingLabel}** — Gateway latency \`${ping}ms\``)
                .setThumbnail(client.user?.displayAvatarURL({ size: 512 }) ?? null)
                .addFields({ name: "📌 Version", value: `\`v${version_1.VERSION}\``, inline: true }, { name: "⚡ Runtime", value: `\`Node.js ${process.version}\``, inline: true }, { name: "📚 Library", value: "`Discord.js v14`", inline: true }, { name: "📡 Servers", value: `**${client.guilds.cache.size.toLocaleString()}**`, inline: true }, { name: "👥 Members", value: `**${totalMembers.toLocaleString()}**`, inline: true }, { name: "🏓 Gateway Ping", value: `\`${ping}ms\``, inline: true }, { name: "⏰ Uptime", value: `\`${fmtUptime(upMs)}\``, inline: true }, { name: "🗄️ Database", value: dbState, inline: true }, { name: "💾 Heap Used", value: `\`${memMB(mem.heapUsed)}\``, inline: true })
                .setFooter({ ...(0, embedStyle_1.footer)(`${pingLabel} · v${version_1.VERSION}`), iconURL: client.user?.displayAvatarURL() })
                .setTimestamp();
        };
        const buildRuntimeEmbed = () => {
            const mem = process.memoryUsage();
            const ping = Math.round(client.ws.ping);
            const { label: pingLabel, emoji: pingEmoji, colour } = pingStatus(ping, client.isReady());
            const upMs = client.uptime ?? 0;
            const heapPct = Math.min(100, Math.round((mem.heapUsed / (mem.heapTotal || 1)) * 100));
            const filled = Math.min(10, Math.round(heapPct / 10));
            const heapBar = "█".repeat(filled) + "░".repeat(Math.max(0, 10 - filled));
            return new discord_js_1.EmbedBuilder()
                .setColor(colour)
                .setTitle("⚙️ Runtime Telemetry")
                .setDescription(`${pingEmoji} Gateway status: **${pingLabel}** — \`${ping}ms\``)
                .addFields({ name: "🧠 Heap Used", value: `\`${memMB(mem.heapUsed)} / ${memMB(mem.heapTotal)}\``, inline: true }, { name: "📦 RSS", value: `\`${memMB(mem.rss)}\``, inline: true }, { name: "🔗 External", value: `\`${memMB(mem.external)}\``, inline: true }, { name: "📊 Heap Usage", value: `\`${heapBar}\` ${heapPct}%`, inline: false }, { name: "⏰ Bot Uptime", value: `\`${fmtUptime(upMs)}\``, inline: true }, { name: "🕰️ Process Uptime", value: `\`${fmtUptime(process.uptime() * 1000)}\``, inline: true }, { name: "🏓 Gateway Ping", value: `\`${ping}ms\``, inline: true }, { name: "💻 Platform", value: `\`${process.platform} (${process.arch})\``, inline: true }, { name: "🔧 Node Version", value: `\`${process.version}\``, inline: true }, { name: "📝 PID", value: `\`${process.pid}\``, inline: true })
                .setFooter({ ...(0, embedStyle_1.footer)("Runtime metrics · press Refresh for new numbers"), iconURL: client.user?.displayAvatarURL() })
                .setTimestamp();
        };
        const buildNetworkEmbed = () => {
            const ping = Math.round(client.ws.ping);
            const { label: pingLabel, emoji: pingEmoji, colour } = pingStatus(ping, client.isReady());
            const totalMembers = client.guilds.cache.reduce((acc, g) => acc + (g.memberCount ?? 0), 0);
            const totalChannels = client.channels.cache.filter(c => !(0, channels_1.isObfuscatedChannel)(c)).size;
            const topGuilds = [...client.guilds.cache.values()]
                .sort((a, b) => (b.memberCount ?? 0) - (a.memberCount ?? 0))
                .slice(0, 5);
            const topField = topGuilds.length > 0
                ? topGuilds.map(g => `• **${g.name}** — ${g.memberCount?.toLocaleString() ?? "N/A"} members`).join("\n")
                : "No guilds cached";
            return new discord_js_1.EmbedBuilder()
                .setColor(colour)
                .setTitle("🌐 Network & Guild Overview")
                .setDescription(`${pingEmoji} Gateway status: **${pingLabel}** — \`${ping}ms\``)
                .addFields({ name: "📡 Servers", value: `**${client.guilds.cache.size.toLocaleString()}**`, inline: true }, { name: "👥 Total Members", value: `**${totalMembers.toLocaleString()}**`, inline: true }, { name: "📺 Channels Cached", value: `**${totalChannels.toLocaleString()}**`, inline: true }, { name: "🔗 WebSocket", value: `${pingEmoji} \`${pingLabel}\` (\`${ping}ms\`)`, inline: false }, { name: "🏆 Largest Servers", value: topField, inline: false })
                .setFooter({ ...(0, embedStyle_1.footer)("Network telemetry"), iconURL: client.user?.displayAvatarURL() })
                .setTimestamp();
        };
        const buildDatabaseEmbed = async () => {
            const ping = Math.round(client.ws.ping);
            const { colour } = pingStatus(ping, client.isReady());
            const dbReady = mongoose_1.default.connection.readyState;
            const stateLabels = {
                0: "🔴 Disconnected",
                1: "🟢 Connected",
                2: "🟡 Connecting",
                3: "🟡 Disconnecting",
            };
            const dbStateLabel = stateLabels[dbReady] ?? "❓ Unknown";
            let dbLatency = "N/A";
            if (dbReady === 1) {
                // Bounded (2 s) like /ping, so a stalled database can't hang the menu.
                const ms = await (0, statusMonitor_1.databaseLatency)().catch(() => null);
                dbLatency = ms === null ? "Timed out" : `${ms}ms`;
            }
            const dbName = mongoose_1.default.connection.name || mongoose_1.default.connection.db?.databaseName || "unknown";
            const collections = mongoose_1.default.connection.modelNames();
            return new discord_js_1.EmbedBuilder()
                .setColor(dbReady === 1 ? colour : discord_js_1.Colors.Red)
                .setTitle("🗄️ Database Diagnostics")
                .addFields({ name: "📡 Connection State", value: dbStateLabel, inline: true }, { name: "⚡ DB Latency", value: `\`${dbLatency}\``, inline: true }, { name: "🗃️ Database Name", value: `\`${dbName}\``, inline: true }, { name: "📋 Registered Models", value: collections.length > 0
                    ? collections.map(c => `\`${c}\``).join(", ")
                    : "None registered", inline: false })
                .setFooter({ ...(0, embedStyle_1.footer)("Database telemetry"), iconURL: client.user?.displayAvatarURL() })
                .setTimestamp();
        };
        const buildSelectMenu = (currentView) => new discord_js_1.ActionRowBuilder().addComponents(new discord_js_1.StringSelectMenuBuilder()
            .setCustomId("about_view")
            .setPlaceholder("Choose a view…")
            .addOptions(new discord_js_1.StringSelectMenuOptionBuilder()
            .setLabel("System Overview").setDescription("Bot info, version, guild count, connectivity")
            .setValue("overview").setEmoji("🛡️").setDefault(currentView === "overview"), new discord_js_1.StringSelectMenuOptionBuilder()
            .setLabel("Runtime Telemetry").setDescription("Memory, heap, uptime, platform")
            .setValue("runtime").setEmoji("⚙️").setDefault(currentView === "runtime"), new discord_js_1.StringSelectMenuOptionBuilder()
            .setLabel("Network & Guilds").setDescription("Guild count, member totals, WebSocket")
            .setValue("network").setEmoji("🌐").setDefault(currentView === "network"), new discord_js_1.StringSelectMenuOptionBuilder()
            .setLabel("Database Diagnostics").setDescription("MongoDB connection, latency, models")
            .setValue("database").setEmoji("🗄️").setDefault(currentView === "database")));
        const buildButtonRow = (disabled = false) => new discord_js_1.ActionRowBuilder().addComponents(new discord_js_1.ButtonBuilder()
            .setCustomId("about_refresh").setLabel("Refresh").setStyle(discord_js_1.ButtonStyle.Primary)
            .setEmoji("🔄").setDisabled(disabled), new discord_js_1.ButtonBuilder()
            .setLabel("Status Page").setStyle(discord_js_1.ButtonStyle.Link)
            .setURL((0, links_1.siteUrl)("/status")), new discord_js_1.ButtonBuilder()
            .setLabel("Documentation").setStyle(discord_js_1.ButtonStyle.Link)
            .setURL((0, links_1.docsUrl)()), new discord_js_1.ButtonBuilder()
            .setLabel("Dashboard").setStyle(discord_js_1.ButtonStyle.Link)
            .setURL((0, links_1.dashboardUrl)()), new discord_js_1.ButtonBuilder()
            .setLabel("Invite").setStyle(discord_js_1.ButtonStyle.Link)
            .setURL((0, links_1.inviteUrl)()));
        const buildView = async (v) => {
            switch (v) {
                case "runtime": return buildRuntimeEmbed();
                case "network": return buildNetworkEmbed();
                case "database": return buildDatabaseEmbed();
                default: return buildOverviewEmbed();
            }
        };
        let view = aboutView(interaction.options.getString("view"));
        const isPrivate = interaction.options.getBoolean("private") ?? false;
        const response = await interaction.reply({
            embeds: [await buildView(view)],
            components: [buildSelectMenu(view), buildButtonRow()],
            withResponse: true,
            ...(isPrivate ? { flags: discord_js_1.MessageFlags.Ephemeral } : {}),
        });
        const sent = response.resource?.message;
        if (!sent)
            return;
        const collector = sent.createMessageComponentCollector({
            idle: 120_000,
            filter: (i) => i.customId === "about_view" || i.customId === "about_refresh",
        });
        collector.on("collect", (i) => (0, collectorGuard_1.guardCollect)("about", i, async () => {
            if (!(await (0, componentOwner_1.ownsComponent)(i, interaction.user.id, "about")))
                return;
            await i.deferUpdate();
            if (i.componentType === discord_js_1.ComponentType.StringSelect && i.customId === "about_view") {
                view = aboutView(i.values[0]);
            }
            const embed = await buildView(view);
            await interaction.editReply({ embeds: [embed], components: [buildSelectMenu(view), buildButtonRow()] });
        }));
        collector.on("end", async () => {
            await interaction.editReply({ components: [buildButtonRow(true)] }).catch(() => null);
        });
    },
};
exports.default = exports.command;
