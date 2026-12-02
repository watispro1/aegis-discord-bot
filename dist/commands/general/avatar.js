"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.command = void 0;
exports.availableAvatarViews = availableAvatarViews;
exports.pickAvatarView = pickAvatarView;
exports.expiredAvatarRow = expiredAvatarRow;
exports.showAvatar = showAvatar;
const discord_js_1 = require("discord.js");
const lookupFormat_1 = require("../../services/lookupFormat");
const collectorGuard_1 = require("../../utils/collectorGuard");
const embedStyle_1 = require("../../utils/embedStyle");
const componentOwner_1 = require("../shared/componentOwner");
const VIEW_LABEL = { main: "Avatar", server: "Server avatar", banner: "Banner" };
const VIEW_EMOJI = { main: "🖼️", server: "🏠", banner: "🏞️" };
/** The views a user has: the main avatar always, a server avatar and a profile banner when set. */
function availableAvatarViews(input) {
    return ["main", ...(input.serverAvatar ? ["server"] : []), ...(input.banner ? ["banner"] : [])];
}
/** The view to open: the requested one when it exists, else the main avatar, with a note saying why. */
function pickAvatarView(requested, available) {
    if (available.includes(requested))
        return { view: requested, note: null };
    const note = requested === "server" ? "No server avatar set, so this is their main avatar." : requested === "banner" ? "They have no profile banner, so this is their avatar." : null;
    return { view: "main", note };
}
/** What stays on the reply once the view switcher expires: a link to the image on screen. */
function expiredAvatarRow(url) {
    return new discord_js_1.ActionRowBuilder().addComponents(new discord_js_1.ButtonBuilder().setStyle(discord_js_1.ButtonStyle.Link).setLabel("Open full size").setURL(url));
}
function imageFor(t, view, extension, size = 4096) {
    const opts = { size, ...(extension ? { extension: extension, forceStatic: extension !== "gif" } : {}) };
    if (view === "banner")
        return t.user.bannerURL(opts) ?? null;
    if (view === "server")
        return t.member?.avatar ? t.member.displayAvatarURL(opts) : null;
    return t.user.displayAvatarURL(opts);
}
function render(t, view, views, note, idPrefix) {
    const hash = view === "banner" ? t.user.banner : view === "server" ? t.member?.avatar : t.user.avatar;
    const animated = Boolean(hash?.startsWith("a_"));
    const main = imageFor(t, view) ?? t.user.displayAvatarURL({ size: 4096 });
    const embed = new discord_js_1.EmbedBuilder()
        .setColor(t.member?.displayColor || t.user.accentColor || embedStyle_1.COLORS.brand)
        .setTitle(`${VIEW_LABEL[view]} of ${t.member?.displayName ?? t.user.displayName ?? t.user.username}`)
        .setImage(main)
        .setDescription(hash ? `Download: ${(0, lookupFormat_1.avatarLinkLine)(ext => imageFor(t, view, ext) ?? main, animated)}` : "They use Discord's default avatar.")
        .setFooter((0, embedStyle_1.footer)(note ?? `${t.user.tag} · ${t.user.id}`));
    const switcher = new discord_js_1.ActionRowBuilder().addComponents(...(views.length > 1 ? views.map(v => new discord_js_1.ButtonBuilder()
        .setCustomId(`${idPrefix}${v}`).setLabel(VIEW_LABEL[v]).setEmoji(VIEW_EMOJI[v])
        .setStyle(v === view ? discord_js_1.ButtonStyle.Primary : discord_js_1.ButtonStyle.Secondary).setDisabled(v === view)) : []), new discord_js_1.ButtonBuilder().setStyle(discord_js_1.ButtonStyle.Link).setLabel("Open full size").setURL(main));
    return { embeds: [embed], components: [switcher], allowedMentions: { parse: [] } };
}
/**
 * Avatar viewer behind /avatar and the Avatar context menu: main avatar,
 * server avatar and profile banner, switchable with buttons, with download
 * links in every format. Works for users who are not in the server too.
 */
async function showAvatar(interaction, user, requested, ephemeral) {
    await interaction.deferReply(ephemeral ? { flags: discord_js_1.MessageFlags.Ephemeral } : {});
    // Banners and accent colours only come with a forced fetch; one request, both views.
    const [full, member] = await Promise.all([
        user.fetch(true).catch(() => user),
        interaction.guild ? interaction.guild.members.fetch(user.id).catch(() => null) : Promise.resolve(null),
    ]);
    const target = { user: full, member };
    const views = availableAvatarViews({ serverAvatar: Boolean(member?.avatar), banner: Boolean(full.banner) });
    const picked = pickAvatarView(requested, views);
    const idPrefix = `avatar_${interaction.id}_`;
    const sent = await interaction.editReply(render(target, picked.view, views, picked.note, idPrefix));
    if (views.length < 2)
        return;
    // The view on screen, so the button left behind when the switcher expires opens that image.
    let current = picked.view;
    const collector = sent.createMessageComponentCollector({
        componentType: discord_js_1.ComponentType.Button,
        idle: 120_000,
        filter: (i) => i.customId.startsWith(idPrefix),
    });
    collector.on("collect", (i) => (0, collectorGuard_1.guardCollect)("avatar", i, async () => {
        if (!(await (0, componentOwner_1.ownsComponent)(i, interaction.user.id, "avatar")))
            return;
        const view = i.customId.slice(idPrefix.length);
        if (!views.includes(view))
            return;
        current = view;
        await i.update(render(target, view, views, null, idPrefix));
    }));
    collector.on("end", () => {
        interaction.editReply({ components: [expiredAvatarRow(imageFor(target, current) ?? full.displayAvatarURL({ size: 4096 }))] }).catch(() => null);
    });
}
exports.command = {
    data: new discord_js_1.SlashCommandBuilder()
        .setName("avatar")
        .setDescription("Show anyone's avatar, server avatar or profile banner in full size, with download links.")
        .addUserOption(o => o.setName("user").setDescription("Whose avatar (defaults to you)").setRequired(false))
        .addBooleanOption(o => o.setName("server").setDescription("Open their server avatar first, when they set one").setRequired(false))
        .addBooleanOption(o => o.setName("banner").setDescription("Open their profile banner first, when they have one").setRequired(false))
        .addBooleanOption(o => o.setName("private").setDescription("Only you can see the reply (default: false)").setRequired(false)),
    guildOnly: true,
    cooldownMs: 2000,
    async execute(interaction) {
        const user = interaction.options.getUser("user") ?? interaction.user;
        const view = interaction.options.getBoolean("banner") ? "banner" : interaction.options.getBoolean("server") ? "server" : "main";
        await showAvatar(interaction, user, view, interaction.options.getBoolean("private") ?? false);
    },
};
exports.default = exports.command;
