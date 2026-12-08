import { SlashCommandBuilder, EmbedBuilder, InteractionContextType, MessageFlags, type ChatInputCommandInteraction } from "discord.js";
import type { Command } from "../../types/discord";
import { economy } from "../../services/economyService";
import { economyGate } from "../../services/economyDiscord";
import { formatCoins, type EconomyConfig } from "../../services/economyLogic";
import type { LeaderboardRank, LeaderboardRow, LeaderboardSort } from "../../services/economyStore";
import { runPager } from "../../services/economyPager";
import { COLORS, footer } from "../../utils/embedStyle";
import { markBeta } from "./lib/beta";
import { gapToNext } from "../../services/economyProfile";
import { betaFooterNote } from "../../services/economyBeta";
import { isPremium } from "../../services/premium";
import { gamblingLeaderboard, getGlobalLeaderboard, messagesLeaderboard } from "../../services/economyLeaderboard";

export const LEADERBOARD_PAGE_SIZE = 10;
const MEDALS = ["🥇", "🥈", "🥉"];

export function formatBoardValue(cfg: EconomyConfig, sort: LeaderboardSort, value: number): string {
  if (sort === "work_xp") return `${value.toLocaleString("en-US")} XP`;
  if (sort === "streak") return `🔥 ${value.toLocaleString("en-US")}d`;
  if (sort === "messages") return `💬 ${value.toLocaleString("en-US")} msg${value === 1 ? "" : "s"}`;
  return formatCoins(cfg, value);
}

/** Leaderboard lines. Mentions render as names but never ping (allowedMentions is empty). */
export function leaderboardLines(rows: LeaderboardRow[], offset: number, cfg: EconomyConfig, viewerId: string, sort: LeaderboardSort = "total"): string[] {
  return rows.map((r, i) => {
    const rank = offset + i + 1;
    const badge = MEDALS[rank - 1] ?? `**${rank}.**`;
    const value = sortValue(r, sort);
    return `${badge} <@${r.userId}> · ${formatBoardValue(cfg, sort, value)}${r.userId === viewerId ? " ← you" : ""}`;
  });
}

/** The zero-based page a rank falls on. */
export function pageOfRank(rank: number, pageSize = LEADERBOARD_PAGE_SIZE): number {
  return Math.max(0, Math.floor((Math.max(1, rank) - 1) / Math.max(1, pageSize)));
}

/** Footer text for the viewer: their rank and the value ranked by, or how to get on the board. */
export function viewerRankText(cfg: EconomyConfig, mine: LeaderboardRank | null, sort: LeaderboardSort = "total"): string {
  if (!mine) return "You're not ranked yet. Earn coins with /daily or /work";
  const pct = mine.total > 1 ? ` · top ${Math.max(1, Math.ceil((mine.rank / mine.total) * 100))}%` : "";
  return `You: #${mine.rank.toLocaleString("en-US")} of ${mine.total.toLocaleString("en-US")} · ${formatBoardValue(cfg, sort, mine.value)}${pct}`;
}

/** "1,200 behind #3" for the viewer's footer; null when the row above can't be read. */
async function placeAbove(guildId: string, mine: LeaderboardRank, sort: LeaderboardSort): Promise<string | null> {
  if (sort === "gambling" || sort === "messages") return null;
  const above = await economy().store.leaderboard(guildId, mine.rank - 2, 1, sort).then(r => r.rows[0] ?? null).catch(() => null);
  return gapToNext(mine.rank, mine.value, above ? sortValue(above, sort) : null);
}

export function sortValue(row: LeaderboardRow, sort: LeaderboardSort): number {
  if (row.value !== undefined) return row.value;
  return sort === "wallet" ? row.balance : sort === "bank" ? row.bank : row.total;
}

const SORT_LABEL: Record<LeaderboardSort, string> = {
  total: "net worth (wallet + bank)",
  wallet: "wallet",
  bank: "bank",
  work_xp: "work XP",
  streak: "daily streak",
  gambling: "gambling net (Premium)",
  messages: "messages (Premium)",
};

const PREMIUM_BOARDS = new Set<LeaderboardSort>(["gambling", "messages"]);

const CATEGORY_CHOICES = [
  { name: "Net worth (wallet + bank)", value: "total" },
  { name: "Wallet", value: "wallet" },
  { name: "Bank", value: "bank" },
  { name: "Work XP", value: "work_xp" },
  { name: "Daily streak", value: "streak" },
  { name: "Gambling net (Premium)", value: "gambling" },
  { name: "Messages (Premium)", value: "messages" },
] as const;

function parseSort(raw: string | null): LeaderboardSort {
  if (raw === "wallet" || raw === "bank" || raw === "work_xp" || raw === "streak" || raw === "gambling" || raw === "messages") return raw;
  return "total";
}

export const command: Command = {
  data: markBeta(new SlashCommandBuilder()
    .setName("leaderboard")
    .setDescription("Server or global economy leaderboards across net worth, wallet, bank, XP, and streaks.")
    .setContexts(InteractionContextType.Guild)
    .addStringOption(o => o.setName("category").setDescription("What to rank by (default: net worth)").addChoices(...CATEGORY_CHOICES))
    .addStringOption(o => o.setName("scope").setDescription("Server board (default) or opted-in Global board")
      .addChoices({ name: "This server", value: "server" }, { name: "Global (opted-in servers)", value: "global" }))
    .addIntegerOption(o => o.setName("page").setDescription("Page to open (default 1)").setMinValue(1).setMaxValue(1000))
    .addStringOption(o => o.setName("sort").setDescription("Alias for category")
      .addChoices(...CATEGORY_CHOICES))
    .addBooleanOption(o => o.setName("hide_from_global").setDescription("Hide or unhide yourself from the global leaderboard"))),
  category: "economy",
  guildOnly: true,
  async execute(interaction: ChatInputCommandInteraction) {
    const cfg = await economyGate(interaction);
    if (!cfg) return;
    const guildId = interaction.guildId!;
    const viewerId = interaction.user.id;

    const hidePref = interaction.options.getBoolean("hide_from_global");
    if (hidePref !== null) {
      await economy().store.ensureAccount(guildId, viewerId);
      await economy().store.apply(guildId, viewerId, { set: { globalOptOut: hidePref } });
      if (!interaction.options.getString("category") && !interaction.options.getString("sort") && !interaction.options.getString("scope")) {
        return interaction.reply({
          content: hidePref
            ? "🙈 You are now **hidden** from the global leaderboard."
            : "👀 You are now **visible** on the global leaderboard (in servers that opt in).",
          flags: MessageFlags.Ephemeral,
        });
      }
    }

    const scope = interaction.options.getString("scope") === "global" ? "global" : "server";
    const sort = parseSort(interaction.options.getString("category") ?? interaction.options.getString("sort"));

    if (scope === "server" && PREMIUM_BOARDS.has(sort) && !(await isPremium(guildId))) {
      return interaction.reply({
        content: `✦ The **${SORT_LABEL[sort].replace(" (Premium)", "")}** leaderboard is an **Thalor Premium** perk. See \`/premium\` to unlock both extra boards.`,
        flags: MessageFlags.Ephemeral,
      });
    }

    if (scope === "global") {
      let total = 0;
      let mine: LeaderboardRank | null = null;
      let rebuiltAt = Date.now();
      await runPager(interaction, {
        prefix: "glb",
        commandName: "leaderboard",
        pageSize: LEADERBOARD_PAGE_SIZE,
        startPage: (interaction.options.getInteger("page") ?? 1) - 1,
        total: async () => {
          const g = await getGlobalLeaderboard(0, 1, viewerId);
          total = g.total;
          mine = g.rank;
          rebuiltAt = g.rebuiltAt;
          return total;
        },
        myPage: async () => (mine ? pageOfRank(mine.rank) : null),
        render: async (info) => {
          const { rows } = await getGlobalLeaderboard(info.start, LEADERBOARD_PAGE_SIZE, viewerId);
          const lines = rows.map((r, i) => {
            const rank = info.start + i + 1;
            const badge = MEDALS[rank - 1] ?? `**${rank}.**`;
            return `${badge} <@${r.userId}> · ${r.total.toLocaleString("en-US")} net${r.userId === viewerId ? " ← you" : ""}`;
          });
          const embed = new EmbedBuilder()
            .setColor(COLORS.brand)
            .setTitle("🌐 Global Economy Leaderboard")
            .setDescription(lines.length ? lines.join("\n") : "No opted-in servers on the global board yet. Staff can opt in via economy settings.")
            .setFooter(footer(`${viewerRankText(cfg, mine, "total")}\nOpted-in servers · Locked item prices · Rebuilt <t:${Math.floor(rebuiltAt / 1000)}:R> · Page ${info.page + 1} of ${info.totalPages}`));
          return { embed };
        },
      });
      return;
    }

    let total = 0;
    // Rank is read once per render (it can change while the board is open).
    let mine: LeaderboardRank | null = null;
    let gap: string | null = null;

    await runPager(interaction, {
      prefix: "lb",
      commandName: "leaderboard",
      pageSize: LEADERBOARD_PAGE_SIZE,
      startPage: (interaction.options.getInteger("page") ?? 1) - 1,
      total: async () => {
        if (sort === "gambling") {
          const res = await gamblingLeaderboard(guildId, 0, 1, viewerId);
          total = res.total; mine = res.rank; gap = null;
          return total;
        }
        if (sort === "messages") {
          const res = await messagesLeaderboard(guildId, 0, 1, viewerId);
          total = res.total; mine = res.rank; gap = null;
          return total;
        }
        const [board, rank] = await Promise.all([economy().leaderboard(guildId, 1, 1, sort), economy().rank(guildId, viewerId, sort)]);
        total = board.total;
        mine = rank;
        gap = rank && rank.rank > 1 ? await placeAbove(guildId, rank, sort) : null;
        return total;
      },
      myPage: async () => (mine ? pageOfRank(mine.rank) : null),
      render: async (info) => {
        const { rows } = sort === "gambling"
          ? await gamblingLeaderboard(guildId, info.start, LEADERBOARD_PAGE_SIZE, viewerId)
          : sort === "messages"
            ? await messagesLeaderboard(guildId, info.start, LEADERBOARD_PAGE_SIZE, viewerId)
            : await economy().leaderboard(guildId, info.page + 1, LEADERBOARD_PAGE_SIZE, sort);
        const embed = new EmbedBuilder()
          .setColor(COLORS.brand)
          .setTitle(`🏆 ${interaction.guild?.name ?? "Server"} leaderboard`)
          .setDescription(rows.length ? leaderboardLines(rows, info.start, cfg, viewerId, sort).join("\n") : "Nobody has any entries yet. Start with `/daily` or `/work`.")
          .setFooter(footer(`${viewerRankText(cfg, mine, sort)}${gap ? ` · ${gap}` : ""}\nBy ${SORT_LABEL[sort]} · Page ${info.page + 1} of ${info.totalPages} · ${total.toLocaleString("en-US")} member${total === 1 ? "" : "s"}\n${betaFooterNote()}`));
        return { embed };
      },
    });
  },
};

export default command;
