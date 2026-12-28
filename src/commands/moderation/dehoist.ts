import {
  SlashCommandBuilder,
  ChatInputCommandInteraction,
  PermissionFlagsBits,
  EmbedBuilder,
  MessageFlags,
  escapeMarkdown,
} from "discord.js";
import { Command } from "../../types/discord";
import { COLORS, footer } from "../../utils/embedStyle";
import { applyDehoist, dehoistService, planForMember } from "../../services/dehoistService";
import {
  DEFAULT_FALLBACK_NAME,
  cleanFallback,
  dehoistName,
  isHoisted,
} from "../../services/dehoistLogic";
import { isRoleHierarchyValid } from "../../permissions/hierarchy";
import { hierarchyRefusalText } from "../../permissions/hierarchyExplain";

export const command: Command = {
  data: new SlashCommandBuilder()
    .setName("dehoist")
    .setDescription(
      "Clean names that start with symbols or blank characters to jump the member list.",
    )
    .addSubcommand((sub) =>
      sub
        .setName("enable")
        .setDescription("Clean hoisted names automatically when members join or change their name")
        .addStringOption((o) =>
          o
            .setName("fallback_name")
            .setDescription(
              `Name used when nothing is left after cleaning (default: ${DEFAULT_FALLBACK_NAME})`,
            )
            .setMaxLength(32),
        ),
    )
    .addSubcommand((sub) =>
      sub.setName("disable").setDescription("Stop cleaning names automatically"),
    )
    .addSubcommand((sub) =>
      sub.setName("status").setDescription("Show whether nickname cleanup is on"),
    )
    .addSubcommand((sub) =>
      sub
        .setName("member")
        .setDescription("Clean one member's name now")
        .addUserOption((o) => o.setName("user").setDescription("The member").setRequired(true)),
    )
    .addSubcommand((sub) =>
      sub
        .setName("preview")
        .setDescription("See what a name would become, without changing anyone")
        .addStringOption((o) =>
          o.setName("name").setDescription("A name to test").setMaxLength(32).setRequired(true),
        ),
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),

  guildOnly: true,
  userPermissions: [PermissionFlagsBits.ManageGuild],
  featurePermissions: [PermissionFlagsBits.ManageNicknames],

  execute: async (interaction: ChatInputCommandInteraction) => {
    const sub = interaction.options.getSubcommand();
    if (sub === "enable") await runToggle(interaction, true);
    else if (sub === "disable") await runToggle(interaction, false);
    else if (sub === "member") await runMember(interaction);
    else if (sub === "preview") await runPreview(interaction);
    else await runStatus(interaction);
  },
};

/** The reply to /dehoist preview. */
export function previewText(name: string, fallback = DEFAULT_FALLBACK_NAME): string {
  if (!isHoisted(name))
    return `✅ \`${name.replace(/`/g, "ˋ")}\` isn't hoisted, so Thalor leaves it alone.`;
  return `🧹 \`${name.replace(/`/g, "ˋ")}\` would become \`${dehoistName(name, fallback).replace(/`/g, "ˋ")}\`.`;
}

async function runToggle(interaction: ChatInputCommandInteraction, enabled: boolean) {
  const guild = interaction.guild!;
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const current = await dehoistService.settings(guild.id);
  const raw = interaction.options.getString("fallback_name");
  const fallbackName = raw === null ? current.fallbackName : cleanFallback(raw);
  await dehoistService.save(guild.id, { enabled, fallbackName });
  if (!enabled)
    return interaction.editReply(
      "✅ Nickname cleanup is off. Names Thalor already cleaned stay as they are.",
    );
  const me = guild.members.me ?? (await guild.members.fetchMe().catch(() => null));
  const warn = me?.permissions.has(PermissionFlagsBits.ManageNicknames)
    ? ""
    : "\n⚠️ Thalor doesn't have **Manage Nicknames**, so nothing will change until it does.";
  return interaction.editReply(
    `🧹 Nickname cleanup is on. When a member joins or changes their name, Thalor strips leading symbols and blank characters (\`!\`, \`.\`, zero-width spaces and the like). A name with nothing left becomes **${escapeMarkdown(fallbackName)}**.\n` +
      `Staff with Manage Nicknames, bots, the owner and members above Thalor's role are skipped. Existing names are only cleaned when they change, or with \`/dehoist member\`.${warn}`,
  );
}

async function runStatus(interaction: ChatInputCommandInteraction) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const s = await dehoistService.settings(interaction.guildId!);
  const embed = new EmbedBuilder()
    .setColor(s.enabled ? COLORS.ok : COLORS.muted)
    .setTitle("🧹 Nickname cleanup")
    .addFields(
      {
        name: "Status",
        value: s.enabled
          ? "On: names are cleaned on join and on change"
          : "Off (`/dehoist enable` turns it on)",
        inline: false,
      },
      { name: "Fallback name", value: s.fallbackName, inline: true },
    )
    .setFooter(footer("Staff with Manage Nicknames are exempt"));
  return interaction.editReply({ embeds: [embed] });
}

async function runMember(interaction: ChatInputCommandInteraction) {
  const guild = interaction.guild!;
  const user = interaction.options.getUser("user", true);
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const member = await guild.members.fetch(user.id).catch(() => null);
  if (!member) return interaction.editReply("❌ That user isn't in this server.");
  if (member.id === interaction.user.id)
    return interaction.editReply("❌ You cannot dehoist yourself.");
  const hierarchyOk = await isRoleHierarchyValid(
    interaction.client,
    guild.id,
    interaction.user.id,
    member.id,
  );
  if (!hierarchyOk) {
    return interaction.editReply(
      await hierarchyRefusalText(
        guild,
        "you",
        interaction.user.id,
        member.id,
        "rename",
        member.user.tag,
      ),
    );
  }
  const s = await dehoistService.settings(guild.id);
  const plan = planForMember(member, s.fallbackName);
  if (!plan.change)
    return interaction.editReply(
      `ℹ️ Left ${escapeMarkdown(member.displayName)} alone: ${plan.why}.`,
    );
  const me = guild.members.me ?? (await guild.members.fetchMe().catch(() => null));
  if (!me?.permissions.has(PermissionFlagsBits.ManageNicknames))
    return interaction.editReply("❌ Thalor needs **Manage Nicknames** to change names.");
  const before = member.displayName;
  const after = await applyDehoist(member, s.fallbackName).catch(() => null);
  return interaction.editReply(
    after
      ? `🧹 Renamed **${escapeMarkdown(before)}** to **${escapeMarkdown(after)}**.`
      : "❌ The nickname could not be changed. Check that Thalor's role is above the member's highest role.",
  );
}

async function runPreview(interaction: ChatInputCommandInteraction) {
  const s = await dehoistService.settings(interaction.guildId!).catch(() => null);
  await interaction.reply({
    content: previewText(interaction.options.getString("name", true), s?.fallbackName),
    flags: MessageFlags.Ephemeral,
  });
}
