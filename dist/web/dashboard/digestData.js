"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.memoryDigestDashboard = memoryDigestDashboard;
exports.liveDigestDashboard = liveDigestDashboard;
const digestLogic_1 = require("../../services/digestLogic");
function memoryDigestDashboard(seed = {}) {
    const saved = [];
    return {
        saved,
        config: async () => saved.at(-1) ?? (0, digestLogic_1.normalizeDigestConfig)(seed.config ?? {}),
        preview: async () => seed.preview ?? null,
        saveConfig: async (_g, c) => { saved.push(c); return c.enabled ? new Date(Date.now() + 86_400_000) : null; },
    };
}
function liveDigestDashboard(client) {
    const svc = () => require("../../services/digestService");
    const cfg = () => require("../../services/configuration");
    return {
        config: async (guildId) => (0, digestLogic_1.normalizeDigestConfig)((await cfg().getGuildConfig(guildId)).digest),
        preview: (guildId) => svc().previewDigest(client, guildId),
        async saveConfig(guildId, config) {
            await cfg().updateGuildConfig(guildId, { digest: config });
            return svc().ensureDigestTask(client, guildId, config);
        },
    };
}
