"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.initTopGG = initTopGG;
const logger_1 = require("../utils/logger");
const POST_INTERVAL_MS = 30 * 60 * 1000; // 30 minutes
function initTopGG(client) {
    const token = process.env.TOPGG_TOKEN;
    if (!token) {
        logger_1.logger.info("Top.gg integration: TOPGG_TOKEN not set. Stats posting disabled.");
        return;
    }
    const postStats = async () => {
        if (!client.isReady() || !client.user)
            return;
        const guildCount = client.guilds.cache.size;
        const botId = client.user.id;
        try {
            const response = await fetch(`https://top.gg/api/bots/${botId}/stats`, {
                method: "POST",
                headers: {
                    "Authorization": token,
                    "Content-Type": "application/json",
                },
                body: JSON.stringify({
                    server_count: guildCount,
                }),
            });
            if (response.ok) {
                logger_1.logger.info(`top.gg stats posted: ${guildCount} server(s)`);
            }
            else {
                const text = await response.text();
                logger_1.logger.warn(`Top.gg stats update returned status ${response.status}: ${text}`);
            }
        }
        catch (err) {
            logger_1.logger.error("Failed to post Top.gg stats:", err);
        }
    };
    void postStats();
    const timer = setInterval(postStats, POST_INTERVAL_MS);
    timer.unref?.();
}
