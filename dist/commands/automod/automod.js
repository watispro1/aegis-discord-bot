"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.command = void 0;
const collectorGuard_1 = require("../../utils/collectorGuard");
const logger_1 = require("../../utils/logger");
const discord_js_1 = require("discord.js");
const automod_1 = require("../../services/automod");
const automodExempt_1 = require("../../services/automodExempt");
const automodSettings_1 = require("../../services/automodSettings");
const premium_1 = require("../../services/premium");
const confirmation_1 = require("../../utils/confirmation");
const listPager_1 = require("../../utils/listPager");
const builder_1 = require("./automod/builder");
const status_1 = require("./automod/status");
const views_1 = require("./automod/views");
const setupKit_1 = require("../config/kit/setupKit");
const discord_1 = require("./automod/discord");
const PAGE = "settings/automod";
/** The status card with its quick toggles; the buttons only answer the person who opened it. */
async function showStatus(interaction, config) {
    const guildId = interaction.guildId;
    const link = (0, setupKit_1.dashboardRow)(guildId, PAGE);
    const initial = (0, status_1.buildStatusPayload)(config);
    const sent = await interaction.editReply({ embeds: [initial.embed], components: [...initial.rows, link] });
    const collector = sent.createMessageComponentCollector({
        time: 180_000,
        filter: (i) => i.user.id === interaction.user.id,
    });
    collector.on("collect", (i) => (0, collectorGuard_1.guardCollect)("automod", i, async () => {
        const key = (0, status_1.toggleKeyFromId)(i.customId);
        if (!key)
            return;
        // Acknowledge first: the save below can take longer than Discord's 3-second window.
        await i.deferUpdate();
        // Re-read so a change made elsewhere since /automod status opened is not overwritten.
        const fresh = await (0, automod_1.getAutomodConfig)(guildId);
        const saved = await (0, automod_1.updateAutomodConfig)(guildId, { [key]: { enabled: !fresh[key].enabled } });
        const updated = (0, status_1.buildStatusPayload)(saved);
        await interaction.editReply({ embeds: [updated.embed], components: [...updated.rows, link] });
    }));
    collector.on("end", async () => {
        await interaction.editReply({ components: [link] }).catch(() => null);
    });
}
/** /automod words clear: confirm, then empty the list. */
async function clearWords(interaction, config) {
    const count = config.words.list.length;
    if (count === 0) {
        await interaction.editReply("ℹ️ There are no blocked words to remove.");
        return;
    }
    const answer = await (0, confirmation_1.requestConfirmation)(interaction, {
        content: `⚠️ Remove all **${count}** blocked word(s)? The blocked words filter stays ${config.words.enabled ? "on" : "off"} but has nothing to catch until you add words again.`,
        confirmLabel: "Remove all words",
    });
    if (answer !== "confirmed")
        return;
    const saved = await (0, automod_1.updateAutomodConfig)(interaction.guildId, { words: { list: [] } });
    await interaction.editReply({
        content: `✅ Removed all ${count} blocked word(s).${(0, views_1.afterChangeLine)(saved, "words")}`,
        components: [(0, setupKit_1.dashboardRow)(interaction.guildId, PAGE)],
    });
}
exports.command = {
    data: builder_1.automodData,
    guildOnly: true,
    // Used by subcommands, buttons or background work; requested on the invite, checked where used.
    featurePermissions: [discord_js_1.PermissionFlagsBits.ManageMessages, discord_js_1.PermissionFlagsBits.ModerateMembers, discord_js_1.PermissionFlagsBits.ManageGuild],
    userPermissions: [discord_js_1.PermissionFlagsBits.ManageGuild],
    /** Suggests the server's blocked words, allowed domains and allowed invite codes. Managers only. */
    autocomplete: async (interaction) => {
        if (!interaction.guildId || !interaction.memberPermissions?.has(discord_js_1.PermissionFlagsBits.ManageGuild)) {
            await interaction.respond([]).catch(() => null);
            return;
        }
        const focused = interaction.options.getFocused(true);
        const config = await (0, automod_1.getAutomodConfig)(interaction.guildId).catch(() => null);
        await interaction.respond(config ? (0, views_1.automodChoices)(config, focused.name, String(focused.value ?? "")) : []).catch(() => null);
    },
    execute: async (interaction) => {
        const group = interaction.options.getSubcommandGroup(false);
        const sub = interaction.options.getSubcommand(true);
        const guildId = interaction.guildId;
        if (group === "discord") {
            try {
                await (0, discord_1.handleDiscordAutomod)(interaction, sub);
            }
            catch (err) {
                logger_1.logger.error(`Failed to handle /automod discord ${sub} for guild ${guildId}`, err);
                await interaction.editReply({ content: "❌ Couldn't change the Discord AutoMod rules. Check `/automod discord status` and try again.", components: [] }).catch(() => null);
            }
            return;
        }
        // Private: replies can contain the blocked words themselves.
        await interaction.deferReply({ flags: discord_js_1.MessageFlags.Ephemeral });
        try {
            const config = await (0, automod_1.getAutomodConfig)(guildId);
            if (sub === "status") {
                await showStatus(interaction, config);
                return;
            }
            if (group === "words" && sub === "list") {
                await (0, listPager_1.replyPagedList)(interaction, {
                    title: `🔤 Blocked words (${config.words.list.length})`,
                    lines: (0, views_1.wordListLines)(config.words.list),
                    empty: "No blocked words yet. Add one with `/automod words add`.",
                    header: `Filter is **${config.words.enabled ? "on" : "off"}** · action \`${config.words.action}\``,
                    perPage: 25,
                    ephemeral: true,
                    note: "Remove one with /automod words remove",
                });
                return;
            }
            if (group === "words" && sub === "clear") {
                await clearWords(interaction, config);
                return;
            }
            if (group === "exempt") {
                const kind = sub.endsWith("role") ? "role" : "channel";
                const id = kind === "role" ? interaction.options.getRole("role", true).id : interaction.options.getChannel("channel", true).id;
                if (kind === "role" && id === guildId && sub.startsWith("add")) {
                    await interaction.editReply("❌ Exempting @everyone would switch automod off for every member. Turn the rule off with `/automod <rule> toggle` instead.");
                    return;
                }
                const edit = (0, automodExempt_1.editExemption)(config, (0, automodExempt_1.parseScope)(interaction.options.getString("rule")), kind, id, sub.startsWith("add"));
                if (edit.ok)
                    await (0, automod_1.updateAutomodConfig)(guildId, edit.patch);
                await interaction.editReply({ content: edit.message, allowedMentions: { parse: [] }, components: edit.ok ? [(0, setupKit_1.dashboardRow)(guildId, PAGE)] : [] });
                return;
            }
            const o = interaction.options;
            // Blocked words saved on the dashboard may keep their capitals; match them without case.
            if (group === "words" && sub === "remove") {
                const stored = (0, views_1.findStoredWord)(config.words.list, o.getString("word", true));
                if (stored !== null) {
                    const saved = await (0, automod_1.updateAutomodConfig)(guildId, { words: { list: config.words.list.filter(w => w !== stored) } });
                    await interaction.editReply({
                        content: `✅ Removed \`${stored}\` from blocked words.${(0, views_1.afterChangeLine)(saved, "words")}`,
                        allowedMentions: { parse: [] },
                        components: [(0, setupKit_1.dashboardRow)(guildId, PAGE)],
                    });
                    return;
                }
            }
            const limits = sub === "add" || sub === "allow"
                ? { words: await (0, premium_1.premiumLimit)(guildId, "automodWords"), allowlist: await (0, premium_1.premiumLimit)(guildId, "automodAllowlist") }
                : undefined;
            const edit = (0, automodSettings_1.automodEdit)(config, group, sub, {
                enabled: o.getBoolean("enabled"),
                action: o.getString("action"),
                word: o.getString("word"),
                domain: o.getString("domain"),
                code: o.getString("code"),
                count: o.getInteger("count"),
                max: o.getInteger("max"),
                window: o.getInteger("window"),
                repeats: o.getInteger("repeats"),
                percent: o.getInteger("percent"),
                zalgo: o.getBoolean("zalgo"),
                minutes: o.getInteger("minutes"),
            }, limits);
            if (!edit.ok) {
                await interaction.editReply({ content: edit.message, allowedMentions: { parse: [] } });
                return;
            }
            const saved = await (0, automod_1.updateAutomodConfig)(guildId, edit.patch);
            const rule = group !== null && group in automodSettings_1.RULE_LABELS ? saved[group] : null;
            const warning = rule && (sub === "toggle" || sub === "action")
                ? (0, views_1.actionPermissionWarning)(interaction.guild?.members.me?.permissions, rule.enabled, rule.action, automodSettings_1.RULE_LABELS[group])
                : "";
            await interaction.editReply({
                content: `${edit.message}${(0, views_1.afterChangeLine)(saved, group)}${warning}`,
                allowedMentions: { parse: [] },
                components: [(0, setupKit_1.dashboardRow)(guildId, PAGE)],
            });
        }
        catch (err) {
            logger_1.logger.error(`Failed to handle /automod ${group ?? ""}/${sub} for guild ${guildId}`, err);
            await interaction.editReply({ content: "❌ Couldn't save the automod settings. Nothing was changed; try again in a moment.", components: [] }).catch(() => null);
        }
    },
};
