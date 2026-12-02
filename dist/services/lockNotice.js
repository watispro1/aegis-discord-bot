"use strict";
/** Pure helpers for the notice /lock posts inside locked channels. */
Object.defineProperty(exports, "__esModule", { value: true });
exports.LOCK_MESSAGE_MAX = void 0;
exports.buildLockNoticeText = buildLockNoticeText;
exports.shouldPostLockNotice = shouldPostLockNotice;
/** Max length of a moderator's custom lock message. */
exports.LOCK_MESSAGE_MAX = 1000;
function buildLockNoticeText({ reason, customMessage, autoUnlockText }) {
    const parts = [];
    const msg = customMessage?.trim();
    if (msg)
        parts.push(msg.slice(0, exports.LOCK_MESSAGE_MAX), "");
    parts.push(`**Reason:** ${reason}`);
    if (autoUnlockText)
        parts.push(`**Auto-unlock:** ${autoUnlockText}`);
    return parts.join("\n");
}
/** Whether to post a notice in the locked channel. */
function shouldPostLockNotice(targetChannelId, invokedInChannelId, hasCustomMessage) {
    return hasCustomMessage || targetChannelId !== invokedInChannelId;
}
