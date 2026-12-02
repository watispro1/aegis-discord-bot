"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.command = void 0;
const discord_js_1 = require("discord.js");
const modal_1 = require("../../utils/modal");
const channels_1 = require("../../utils/channels");
const hierarchy_1 = require("../../permissions/hierarchy");
const rolePanelService_1 = require("../../services/rolePanelService");
const manage_1 = require("./rolepanel/manage");
const setupKit_1 = require("../config/kit/setupKit");
const rolePanelLogic_1 = require("../../services/rolePanelLogic");
const configuration_1 = require("../../services/configuration");
exports.command = {
    data: new discord_js_1.SlashCommandBuilder()
        .setName("rolepanel")
        .setDescription("Role panels: members pick their own roles with buttons or a dropdown.")
        .setDMPermission(false)
        .setDefaultMemberPermissions(discord_js_1.PermissionFlagsBits.ManageRoles)
        .addSubcommand(sub => sub
        .setName("create")
        .setDescription("Post a role panel (up to 3 roles); a form asks for the title, text and labels.")
        .addChannelOption(opt => opt.setName("channel").setDescription("Text channel for the panel").addChannelTypes(discord_js_1.ChannelType.GuildText).setRequired(true))
        .addRoleOption(opt => opt.setName("role1").setDescription("First role (must be below Aegis's role)").setRequired(true))
        .addRoleOption(opt => opt.setName("role2").setDescription("Second role (optional)").setRequired(false))
        .addRoleOption(opt => opt.setName("role3").setDescription("Third role (optional)").setRequired(false))
        .addStringOption(opt => opt
        .setName("style")
        .setDescription("How members pick roles (default: buttons)")
        .setRequired(false)
        .addChoices({ name: "Buttons", value: "button" }, { name: "Dropdown menu", value: "dropdown" }))
        .addBooleanOption(opt => opt.setName("exclusive").setDescription("Members can hold only one role from this panel (default: off)").setRequired(false))
        .addRoleOption(opt => opt.setName("required_role").setDescription("Only members with this role can use the panel (optional)").setRequired(false)))
        .addSubcommand(sub => sub
        .setName("list")
        .setDescription("List this server's role panels, a page at a time (only you see it)."))
        .addSubcommand(sub => sub
        .setName("delete")
        .setDescription("Delete a role panel and its message (asks to confirm).")
        .addStringOption(opt => opt.setName("id").setMaxLength(100).setDescription("Panel; start typing its title to pick it").setRequired(true).setAutocomplete(true))),
    category: "roles",
    guildOnly: true,
    noAutoDefer: true,
    // Used by subcommands, buttons or background work; requested on the invite, checked where used.
    featurePermissions: [discord_js_1.PermissionFlagsBits.ManageRoles],
    autocomplete: manage_1.panelAutocomplete,
    async execute(interaction) {
        if (!interaction.guild)
            return;
        const subcommand = interaction.options.getSubcommand();
        // create (modal)
        if (subcommand === "create") {
            if (!interaction.memberPermissions?.has(discord_js_1.PermissionFlagsBits.ManageRoles)) {
                await interaction.reply({ content: "❌ You need `Manage Roles` permission to create role panels.", flags: discord_js_1.MessageFlags.Ephemeral });
                return;
            }
            const channel = interaction.options.getChannel("channel", true);
            const role1 = interaction.options.getRole("role1", true);
            const role2 = interaction.options.getRole("role2");
            const role3 = interaction.options.getRole("role3");
            const style = (0, rolePanelLogic_1.normalizePanelStyle)(interaction.options.getString("style"));
            const exclusive = interaction.options.getBoolean("exclusive") ?? false;
            const requiredRole = interaction.options.getRole("required_role");
            const picked = [role1, role2, role3].filter((r) => Boolean(r));
            if (new Set(picked.map(r => r.id)).size !== picked.length) {
                await interaction.reply({ content: "❌ Each role can only appear once on a panel.", flags: discord_js_1.MessageFlags.Ephemeral });
                return;
            }
            if (requiredRole && picked.some(r => r.id === requiredRole.id)) {
                await interaction.reply({ content: "❌ The required role cannot also be one of the panel's roles.", flags: discord_js_1.MessageFlags.Ephemeral });
                return;
            }
            // Never post to a channel Aegis cannot see.
            if ((0, channels_1.isObfuscatedChannel)(channel) || (0, channels_1.isObfuscatedChannel)(interaction.guild.channels.cache.get(channel.id))) {
                await interaction.reply({ content: `❌ ${(0, channels_1.hiddenChannelMessage)(channel.id)}`, flags: discord_js_1.MessageFlags.Ephemeral });
                return;
            }
            // Anyone can take a panel role by clicking, the creator included, so each
            // must be below the creator's own highest role (as Discord requires for
            // assigning roles by hand).
            const tooHigh = (0, hierarchy_1.roleAboveActor)({
                ownerId: interaction.guild.ownerId,
                actorId: interaction.user.id,
                actorTopPosition: await (0, hierarchy_1.memberTopRolePosition)(interaction.guild, interaction.user.id),
                roles: picked,
            });
            if (tooHigh) {
                await interaction.reply({
                    content: `❌ You can't put <@&${tooHigh.id}> on a role panel: it is equal to or above your highest role.`,
                    flags: discord_js_1.MessageFlags.Ephemeral,
                });
                return;
            }
            if (requiredRole && requiredRole.id === interaction.guild.id) {
                await interaction.reply({ content: "❌ Everyone has @everyone, so it can't be the required role. Leave `required_role` empty instead.", flags: discord_js_1.MessageFlags.Ephemeral });
                return;
            }
            // Aegis hands these roles out when members click, so check it can before opening the form.
            for (const role of picked) {
                const problem = (0, setupKit_1.botRoleProblem)(interaction.guild, role, "on a role panel");
                if (problem) {
                    await interaction.reply({ content: problem, flags: discord_js_1.MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
                    return;
                }
            }
            const channelProblem = await (0, setupKit_1.botChannelProblem)(interaction.guild, channel, setupKit_1.POST_EMBED_PERMISSIONS);
            if (channelProblem) {
                await interaction.reply({ content: channelProblem, flags: discord_js_1.MessageFlags.Ephemeral });
                return;
            }
            const modal = new discord_js_1.ModalBuilder()
                .setCustomId((0, modal_1.scopedModalId)("rolepanel_create_modal", interaction.id))
                .setTitle("Role Panel Details");
            const titleInput = new discord_js_1.TextInputBuilder()
                .setCustomId("panel_title")
                .setLabel("Panel Title")
                .setStyle(discord_js_1.TextInputStyle.Short)
                .setMaxLength(100)
                .setRequired(true)
                .setPlaceholder("e.g. Choose Your Roles");
            const descInput = new discord_js_1.TextInputBuilder()
                .setCustomId("panel_desc")
                .setLabel("Panel Description / Instructions")
                .setStyle(discord_js_1.TextInputStyle.Paragraph)
                .setMaxLength(2000)
                .setRequired(true)
                .setPlaceholder("e.g. Click the buttons below to receive the corresponding roles.");
            const label1Input = new discord_js_1.TextInputBuilder()
                .setCustomId("label1")
                .setLabel(`Label for ${role1.name}`.slice(0, 45))
                .setStyle(discord_js_1.TextInputStyle.Short)
                .setMaxLength(80)
                .setRequired(false)
                .setPlaceholder(role1.name.slice(0, 100));
            modal.addComponents(new discord_js_1.ActionRowBuilder().addComponents(titleInput), new discord_js_1.ActionRowBuilder().addComponents(descInput), new discord_js_1.ActionRowBuilder().addComponents(label1Input));
            // Roles 2 and 3 are optional
            if (role2) {
                const label2Input = new discord_js_1.TextInputBuilder()
                    .setCustomId("label2")
                    .setLabel(`Label for ${role2.name}`.slice(0, 45))
                    .setStyle(discord_js_1.TextInputStyle.Short)
                    .setMaxLength(80)
                    .setRequired(false)
                    .setPlaceholder(role2.name.slice(0, 100));
                modal.addComponents(new discord_js_1.ActionRowBuilder().addComponents(label2Input));
            }
            if (role3) {
                const label3Input = new discord_js_1.TextInputBuilder()
                    .setCustomId("label3")
                    .setLabel(`Label for ${role3.name}`.slice(0, 45))
                    .setStyle(discord_js_1.TextInputStyle.Short)
                    .setMaxLength(80)
                    .setRequired(false)
                    .setPlaceholder(role3.name.slice(0, 100));
                modal.addComponents(new discord_js_1.ActionRowBuilder().addComponents(label3Input));
            }
            await interaction.showModal(modal);
            const modalResponse = await interaction.awaitModalSubmit({
                time: 300_000,
                filter: (m) => m.user.id === interaction.user.id && m.customId === (0, modal_1.scopedModalId)("rolepanel_create_modal", interaction.id),
            }).catch(() => null);
            if (!modalResponse)
                return;
            await modalResponse.deferReply({ flags: discord_js_1.MessageFlags.Ephemeral });
            const title = modalResponse.fields.getTextInputValue("panel_title");
            const description = modalResponse.fields.getTextInputValue("panel_desc");
            const getFieldVal = (id, fallback) => {
                try {
                    return modalResponse.fields.getTextInputValue(id).trim() || fallback;
                }
                catch {
                    return fallback;
                }
            };
            const rolesInput = [];
            const label1 = getFieldVal("label1", role1.name);
            rolesInput.push({ roleId: role1.id, label: label1 });
            if (role2) {
                const label2 = getFieldVal("label2", role2.name);
                rolesInput.push({ roleId: role2.id, label: label2 });
            }
            if (role3) {
                const label3 = getFieldVal("label3", role3.name);
                rolesInput.push({ roleId: role3.id, label: label3 });
            }
            // Respect the guild's max-roles-per-panel setting (default 25).
            const maxRoles = await (0, configuration_1.getGuildConfig)(interaction.guild.id)
                .then((cfg) => cfg.roles.maxRolesPerPanel)
                .catch(() => configuration_1.MAX_ROLES_PER_PANEL);
            if (rolesInput.length > maxRoles) {
                await modalResponse.editReply(`❌ This server allows at most ${maxRoles} role(s) per panel.`);
                return;
            }
            const panel = await (0, rolePanelService_1.createRolePanel)(interaction.guild, channel, title, description, rolesInput, {
                style,
                mode: exclusive ? "exclusive" : "multi",
                requiredRoleId: requiredRole?.id ?? null,
            });
            if (panel) {
                await modalResponse.editReply({
                    embeds: [
                        new discord_js_1.EmbedBuilder()
                            .setColor(0x9B59B6)
                            .setTitle("✅ Role Panel Created")
                            .setDescription(`Your role panel has been successfully posted in <#${channel.id}>.`)
                            .addFields({ name: "🆔 Panel ID", value: `\`${panel.id}\``, inline: true }, { name: "🔘 Roles", value: `${rolesInput.length}`, inline: true }, { name: "🎛️ Style", value: style === "dropdown" ? "Dropdown" : "Buttons", inline: true }, { name: "☝️ Pick only one", value: exclusive ? "Yes" : "No", inline: true }, { name: "🔒 Required role", value: requiredRole ? `<@&${requiredRole.id}>` : "None", inline: true })
                            .setTimestamp()
                    ],
                    components: [(0, setupKit_1.dashboardRow)(interaction.guild.id, "panels")],
                    allowedMentions: { parse: [] },
                });
            }
            else {
                await modalResponse.editReply("❌ Couldn't post the role panel. Check that Aegis can **View Channel**, **Send Messages** and **Embed Links** in that channel.");
            }
            return;
        }
        if (subcommand === "list") {
            await (0, manage_1.listPanels)(interaction, interaction.guild);
            return;
        }
        if (subcommand === "delete") {
            await (0, manage_1.deletePanel)(interaction, interaction.guild);
            return;
        }
    },
};
exports.default = exports.command;
