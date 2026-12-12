/**
 * /antinuke: the opt-in anti-nuke module (off by default). Status needs
 * Manage Server; settings changes need Administrator and are posted to the mod log, since anti-nuke guards
 * against a compromised staff account. The rules are in
 * src/services/antiNukeLogic.ts and the audit-log handler in antiNukeService.ts.
 */
import {
  SlashCommandBuilder,
  ChatInputCommandInteraction,
  PermissionFlagsBits,
  EmbedBuilder,
  MessageFlags,
} from "discord.js";
import { Command } from "../../types/discord";
import { COLORS, footer } from "../../utils/embedStyle";
import { sendGuildLog } from "../../services/logging";
import { antiNukeService } from "../../services/antiNukeService";
import { ANTINUKE_LIMITS, type AntiNukeSettings } from "../../services/antiNukeLogic";
import {
  ACTION_LABELS,
  WATCHED_LINE,
  actionLine,
  applyOptions,
  changeLogLine,
  editWhitelist,
  enabledText,
  limitLine,
  missingForAntiNuke,
  permissionWarning,
  whitelistLine,
} from "./antinuke/views";

const L = ANTINUKE_LIMITS;

export const ADMIN_ONLY =
  "❌ Changing anti-nuke needs **Administrator**, so a single compromised moderator account cannot turn it off. `/antinuke status` is open to Manage Server.";

export const command: Command = {
  data: new SlashCommandBuilder()
    .setName("antinuke")
    .setDescription(
      "Stop a compromised staff account from mass-deleting channels and roles or mass-banning.",
    )
    .addSubcommand((sub) =>
      sub.setName("enable").setDescription("Turn anti-nuke on for this server (off by default)"),
    )
    .addSubcommand((sub) =>
      sub
        .setName("disable")
        .setDescription("Turn anti-nuke off; settings and the whitelist are kept"),
    )
    .addSubcommand((sub) =>
      sub
        .setName("status")
        .setDescription("Show whether anti-nuke is on, its limits, action and whitelist"),
    )
    .addSubcommand((sub) =>
      sub
        .setName("limits")
        .setDescription("How many destructive actions, in how many seconds, trigger anti-nuke")
        .addIntegerOption((o) =>
          o
            .setName("threshold")
            .setDescription(
              `Actions by one account that trigger it (${L.threshold.min}-${L.threshold.max}, default ${L.threshold.default})`,
            )
            .setMinValue(L.threshold.min)
            .setMaxValue(L.threshold.max),
        )
        .addIntegerOption((o) =>
          o
            .setName("window")
            .setDescription(
              `Seconds they are counted over (${L.windowSeconds.min}-${L.windowSeconds.max}, default ${L.windowSeconds.default})`,
            )
            .setMinValue(L.windowSeconds.min)
            .setMaxValue(L.windowSeconds.max),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName("action")
        .setDescription("What Thalor does to an account that triggers anti-nuke")
        .addStringOption((o) =>
          o
            .setName("type")
            .setDescription("Remove dangerous roles (default) or time the member out")
            .setRequired(true)
            .addChoices(
              { name: ACTION_LABELS.strip, value: "strip" },
              { name: ACTION_LABELS.timeout, value: "timeout" },
            ),
        )
        .addIntegerOption((o) =>
          o
            .setName("timeout_minutes")
            .setDescription(
              `Timeout length, also the fallback (${L.timeoutMinutes.min}-${L.timeoutMinutes.max}, default ${L.timeoutMinutes.default})`,
            )
            .setMinValue(L.timeoutMinutes.min)
            .setMaxValue(L.timeoutMinutes.max),
        ),
    )
    .addSubcommandGroup((group) =>
      group
        .setName("whitelist")
        .setDescription("Members and roles anti-nuke never acts on")
        .addSubcommand((sub) =>
          sub
            .setName("add")
            .setDescription("Never act on this member or role (for example a trusted bot)")
            .addUserOption((o) => o.setName("user").setDescription("A member to whitelist"))
            .addRoleOption((o) => o.setName("role").setDescription("A role to whitelist")),
        )
        .addSubcommand((sub) =>
          sub
            .setName("remove")
            .setDescription("Take a member or role off the whitelist")
            .addUserOption((o) => o.setName("user").setDescription("The member to remove"))
            .addRoleOption((o) => o.setName("role").setDescription("The role to remove")),
        ),
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),

  guildOnly: true,
  // Status needs Manage Server; every change also needs Administrator (checked in execute, as /preset apply does).
  userPermissions: [PermissionFlagsBits.ManageGuild],
  // Used by the background response; View Audit Log is optional and checked by /antinuke status.
  featurePermissions: [PermissionFlagsBits.ManageRoles, PermissionFlagsBits.ModerateMembers],

  execute: async (interaction: ChatInputCommandInteraction) => {
    const group = interaction.options.getSubcommandGroup(false);
    const sub = interaction.options.getSubcommand();
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    if (
      sub !== "status" &&
      !interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)
    ) {
      await interaction.editReply(ADMIN_ONLY);
      return;
    }
    if (group === "whitelist") await runWhitelist(interaction, sub === "add");
    else if (sub === "enable" || sub === "disable") await runToggle(interaction, sub === "enable");
    else if (sub === "limits" || sub === "action") await runOptions(interaction, sub);
    else await runStatus(interaction);
  },
};

async function botMissing(interaction: ChatInputCommandInteraction): Promise<string[]> {
  const guild = interaction.guild!;
  const me = guild.members.me ?? (await guild.members.fetchMe().catch(() => null));
  return missingForAntiNuke(me?.permissions);
}

/** Saves and records the change in the mod log, so a disable by a hijacked account is visible. */
async function save(
  interaction: ChatInputCommandInteraction,
  s: AntiNukeSettings,
  what: string,
): Promise<void> {
  await antiNukeService.save(interaction.guildId!, s);
  await sendGuildLog(
    interaction.client,
    interaction.guildId!,
    {
      color: COLORS.info,
      title: "🛡️ Anti-nuke settings changed",
      description: changeLogLine(interaction.user.id, what),
    },
    "modActions",
  ).catch(() => false);
}

async function runToggle(interaction: ChatInputCommandInteraction, enabled: boolean) {
  const current = await antiNukeService.settings(interaction.guildId!);
  const next = { ...current, enabled };
  await save(interaction, next, enabled ? "turned anti-nuke **on**." : "turned anti-nuke **off**.");
  if (!enabled)
    return interaction.editReply(
      "✅ Anti-nuke is off. Its limits, action and whitelist are kept for when you turn it back on.",
    );
  return interaction.editReply(enabledText(next, await botMissing(interaction)));
}

async function runOptions(interaction: ChatInputCommandInteraction, sub: "limits" | "action") {
  const current = await antiNukeService.settings(interaction.guildId!);
  const o = interaction.options;
  const next = applyOptions(
    current,
    sub === "limits"
      ? { threshold: o.getInteger("threshold"), windowSeconds: o.getInteger("window") }
      : { action: o.getString("type", true), timeoutMinutes: o.getInteger("timeout_minutes") },
  );
  const line = sub === "limits" ? limitLine(next) : actionLine(next);
  await save(
    interaction,
    next,
    `set the anti-nuke ${sub === "limits" ? "limit" : "action"} to: ${line}.`,
  );
  const off = next.enabled ? "" : "\nℹ️ Anti-nuke is off; `/antinuke enable` turns it on.";
  return interaction.editReply(
    `✅ ${sub === "limits" ? "Triggers at" : "Response"}: **${line}**.${off}`,
  );
}

async function runWhitelist(interaction: ChatInputCommandInteraction, add: boolean) {
  const user = interaction.options.getUser("user");
  const role = interaction.options.getRole("role");
  if (!user === !role)
    return interaction.editReply("❌ Pick a **user** or a **role** (one at a time).");
  const current = await antiNukeService.settings(interaction.guildId!);
  const change = editWhitelist(current, user ? "user" : "role", (user ?? role)!.id, add);
  if (change.changed)
    await save(
      interaction,
      change.settings,
      `${add ? "added" : "removed"} ${user ? `<@${user.id}>` : `<@&${role!.id}>`} ${add ? "to" : "from"} the anti-nuke whitelist.`,
    );
  return interaction.editReply({ content: change.message, allowedMentions: { parse: [] } });
}

async function runStatus(interaction: ChatInputCommandInteraction) {
  const s = await antiNukeService.settings(interaction.guildId!);
  const missing = await botMissing(interaction);
  const embed = new EmbedBuilder()
    .setColor(s.enabled ? (missing.length ? COLORS.warn : COLORS.ok) : COLORS.muted)
    .setTitle("🛡️ Anti-nuke")
    .addFields(
      {
        name: "Status",
        value: s.enabled ? "On" : "Off (`/antinuke enable` turns it on)",
        inline: false,
      },
      { name: "Triggers at", value: `${limitLine(s)} (${WATCHED_LINE})`, inline: false },
      { name: "Response", value: actionLine(s), inline: false },
      { name: "Whitelist", value: whitelistLine(s), inline: false },
    )
    .setFooter(footer("The owner and Thalor are always exempt"));
  const warn = permissionWarning(missing).trim();
  if (warn) embed.setDescription(warn);
  return interaction.editReply({ embeds: [embed] });
}
