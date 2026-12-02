"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.greetingSettings = greetingSettings;
exports.greetingTestBlock = greetingTestBlock;
exports.testValues = testValues;
exports.greetingTestPermissions = greetingTestPermissions;
exports.sendGreetingTest = sendGreetingTest;
/**
 * `/welcome test`: posts the saved welcome or goodbye message for real, in its
 * channel, with the moderator standing in for the member. Catches a missing
 * permission or a broken template before a real member joins.
 */
const discord_js_1 = require("discord.js");
const embedSpec_1 = require("./embedSpec");
const templateText_1 = require("./templateText");
const configuration_1 = require("./configuration");
const channels_1 = require("../utils/channels");
function greetingSettings(config, kind) {
    const key = (suffix) => config[`${kind}${suffix}`];
    return {
        enabled: key("Enabled") === true,
        channelId: typeof key("ChannelId") === "string" ? key("ChannelId") : null,
        message: typeof key("Message") === "string" ? key("Message") : null,
        embed: key("Embed") ?? null,
    };
}
/** Why the test can't run, or null when it can. A turned-off message still tests, with a note. */
function greetingTestBlock(s, kind) {
    if (!s.channelId)
        return `❌ No ${kind} channel is set. Set one first${kind === "welcome" ? " with `/welcome channel`" : " on the dashboard"}.`;
    if (!s.message?.trim() && !s.embed)
        return `❌ The ${kind} message is empty. Write one first${kind === "welcome" ? " with `/welcome message`" : " on the dashboard"}.`;
    return null;
}
/** The template values for a test: the moderator as the member. */
function testValues(member, kind, now = Date.now()) {
    return {
        // Goodbyes never ping (the member has left), so they use the plain name.
        user: kind === "welcome" ? `<@${member.id}>` : member.user.username,
        username: member.user.username,
        server: member.guild.name,
        memberCount: member.guild.memberCount,
        timeInServer: (0, templateText_1.describeStay)(member.joinedTimestamp, now),
    };
}
/** What a real greeting needs in its channel: Embed Links only when it carries an embed. */
function greetingTestPermissions(hasEmbed) {
    return [
        [discord_js_1.PermissionFlagsBits.ViewChannel, "View Channel"],
        [discord_js_1.PermissionFlagsBits.SendMessages, "Send Messages"],
        ...(hasEmbed ? [[discord_js_1.PermissionFlagsBits.EmbedLinks, "Embed Links"]] : []),
    ];
}
/** Post the test. Returns the reply for the moderator. */
async function sendGreetingTest(member, kind) {
    const config = await (0, configuration_1.getGuildConfig)(member.guild.id);
    const s = greetingSettings(config, kind);
    const blocked = greetingTestBlock(s, kind);
    if (blocked)
        return blocked;
    const channel = member.guild.channels.cache.get(s.channelId) ?? await member.guild.channels.fetch(s.channelId).catch(() => null);
    if (!channel || !channel.isTextBased() || !("send" in channel))
        return `❌ The ${kind} channel no longer exists. Pick a new one.`;
    if ((0, channels_1.isObfuscatedChannel)(channel))
        return `❌ Aegis can't see <#${channel.id}> (no View Channel there).`;
    const me = member.guild.members.me;
    const perms = me ? channel.permissionsFor(me) : null;
    const missing = greetingTestPermissions(Boolean(s.embed)).filter(([bit]) => !perms?.has(bit)).map(([, name]) => name);
    if (missing.length)
        return `❌ Aegis is missing **${missing.join(", ")}** in <#${channel.id}>, so real ${kind} messages would fail too.`;
    const values = testValues(member, kind);
    const content = (0, templateText_1.renderTemplate)(s.message ?? "", values).slice(0, 1900);
    const embeds = s.embed ? [(0, embedSpec_1.buildEmbedFromSpec)(s.embed, values)] : [];
    const header = `-# Test ${kind} message sent with /welcome test by ${member.user.username}`;
    try {
        // A test never pings anyone, not even the moderator.
        await channel.send({ content: [header, content].filter(Boolean).join("\n"), embeds, allowedMentions: { parse: [] } });
    }
    catch {
        return `❌ Discord refused the message in <#${channel.id}>. Check the embed's image links and Aegis's permissions there.`;
    }
    return `✅ Sent a test ${kind} message to <#${channel.id}>.${s.enabled ? "" : ` ${kind === "welcome" ? "Welcome" : "Goodbye"} messages are turned **off**, so real members won't see it until you turn them on.`}`;
}
