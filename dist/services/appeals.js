"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.APPEAL_STATUS_LABELS = exports.APPEAL_CODE = exports.APPEAL_NOTE_MAX = exports.APPEAL_STATUSES = void 0;
exports.toAppealRecord = toAppealRecord;
exports.listAppeals = listAppeals;
exports.getAppeal = getAppeal;
exports.reviewBanAppeal = reviewBanAppeal;
const safeText_1 = require("../utils/safeText");
/**
 * Ban appeal review, shared by `/appeal review` and the web dashboard.
 *
 * Reviewing is atomic: the status only moves from "pending" once, so two
 * moderators (or a slash command and a dashboard click) cannot both decide the
 * same appeal. Approving lifts the ban in Discord; either decision DMs the
 * appellant when their DMs are open.
 */
const discord_js_1 = require("discord.js");
const mongo_1 = require("../database/mongo");
const logger_1 = require("../utils/logger");
const softFail_1 = require("../utils/softFail");
exports.APPEAL_STATUSES = ["pending", "approved", "denied", "expired"];
exports.APPEAL_NOTE_MAX = 512;
/** Codes look like AGS-K7X2. */
exports.APPEAL_CODE = /^AGS-[A-Z0-9]{4}$/;
exports.APPEAL_STATUS_LABELS = {
    pending: { emoji: "⏳", color: 0xFEE75C, label: "Pending Review" },
    approved: { emoji: "✅", color: 0x57F287, label: "Approved" },
    denied: { emoji: "❌", color: 0xED4245, label: "Denied" },
    expired: { emoji: "💤", color: 0x99AAB5, label: "Expired" },
};
function toAppealRecord(doc) {
    const date = (v) => (v ? new Date(v) : null);
    const status = String(doc.status ?? "pending");
    return {
        code: String(doc.appealCode ?? ""),
        guildId: String(doc.guildId ?? ""),
        userId: String(doc.userId ?? ""),
        moderatorId: String(doc.moderatorId ?? ""),
        banReason: String(doc.banReason ?? ""),
        appealText: typeof doc.appealText === "string" ? doc.appealText : null,
        status: exports.APPEAL_STATUSES.includes(status) ? status : "pending",
        reviewedBy: typeof doc.reviewedBy === "string" ? doc.reviewedBy : null,
        reviewNote: typeof doc.reviewNote === "string" ? doc.reviewNote : null,
        reviewedAt: date(doc.reviewedAt),
        createdAt: date(doc.createdAt) ?? new Date(0),
    };
}
async function listAppeals(guildId, status, opts = {}) {
    const query = status === "all" ? { guildId } : { guildId, status };
    const [docs, total] = await Promise.all([
        mongo_1.BanAppealModel.find(query).sort({ createdAt: -1 }).skip(opts.skip ?? 0).limit(opts.limit ?? 15).lean(),
        mongo_1.BanAppealModel.countDocuments(query),
    ]);
    return { items: docs.map(d => toAppealRecord(d)), total };
}
async function getAppeal(guildId, code) {
    const upper = code.toUpperCase();
    if (!exports.APPEAL_CODE.test(upper))
        return null;
    const doc = await mongo_1.BanAppealModel.findOne({ guildId, appealCode: upper }).lean();
    return doc ? toAppealRecord(doc) : null;
}
/**
 * Decide a pending appeal. `reviewer.tag` goes into the Discord audit-log
 * reason for the unban.
 */
async function reviewBanAppeal(client, guildId, code, decision, note, reviewer) {
    const upper = code.toUpperCase();
    const updated = await mongo_1.BanAppealModel.findOneAndUpdate({ appealCode: upper, guildId, status: "pending" }, { $set: { status: decision, reviewedBy: reviewer.id, reviewNote: note, reviewedAt: new Date() } }, { returnDocument: "after" }).lean();
    if (!updated) {
        const existing = await mongo_1.BanAppealModel.findOne({ appealCode: upper, guildId }).lean();
        if (!existing)
            return { ok: false, reason: "not_found" };
        return { ok: false, reason: "already_reviewed", status: toAppealRecord(existing).status };
    }
    const appeal = toAppealRecord(updated);
    const guild = client.guilds?.cache?.get(guildId) ?? null;
    let unban = null;
    if (decision === "approved") {
        try {
            if (!guild)
                throw new Error("guild not cached");
            await guild.bans.remove(appeal.userId, (0, safeText_1.auditReason)(`Ban appeal ${upper} approved by ${reviewer.tag}`));
            unban = "done";
            const { clearTimedUnbans } = await Promise.resolve().then(() => __importStar(require("./tempBan")));
            await clearTimedUnbans(guildId, appeal.userId).catch(() => 0);
        }
        catch (err) {
            logger_1.logger.warn(`Appeal ${upper}: automatic unban failed in guild ${guildId}: ${err?.message ?? err}`);
            unban = "failed";
        }
    }
    let dmSent = false;
    try {
        const s = exports.APPEAL_STATUS_LABELS[decision];
        const appellant = await client.users.fetch(appeal.userId);
        const dmEmbed = new discord_js_1.EmbedBuilder()
            .setColor(s.color)
            .setTitle(`${s.emoji} Your Ban Appeal Has Been ${s.label}`)
            .setDescription(decision === "approved"
            ? `Your ban appeal (\`${upper}\`) in **${guild?.name ?? "the server"}** has been **approved**. You may rejoin the server.`
            : `Your ban appeal (\`${upper}\`) in **${guild?.name ?? "the server"}** has been **denied**. The ban remains in effect.`)
            .addFields({ name: "💬 Staff Note", value: note ?? "No additional comments." })
            .setTimestamp();
        dmSent = (await appellant.send({ embeds: [dmEmbed] }).catch((0, softFail_1.softFail)(`Appeal decision DM to ${appellant.id}`, "debug"))) !== null;
    }
    catch {
        /* user left Discord or DMs closed */
    }
    return { ok: true, appeal, unban, dmSent };
}
