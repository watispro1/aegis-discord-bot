"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.aegisFramework = exports.frameworkConfigCollection = exports.AEGIS_PLUGINS = void 0;
exports.startFramework = startFramework;
/**
 * Aegis's instance of MythicalPluginMk3. Plugins listed here run next to the
 * commands in src/commands: the loader registers their commands, the
 * component router sends their customIds here, and main.ts runs their
 * lifecycle hooks. See https://github.com/watispro1/MythicalPluginMk3.
 */
const mythicalpluginmk3_1 = require("mythicalpluginmk3");
const frameworkModels_1 = require("../database/frameworkModels");
const env_1 = require("../config/env");
const premium_1 = require("../config/premium");
const links_1 = require("../config/links");
const premium_2 = require("../services/premium");
const embedStyle_1 = require("../utils/embedStyle");
const logger_1 = require("../utils/logger");
const errorReport_1 = require("../utils/errorReport");
const executor_1 = require("../commands/executor");
const componentOwner_1 = require("../commands/shared/componentOwner");
const expired_1 = require("../bot/interactions/expired");
const info_1 = require("../plugins/info");
/** Every plugin Aegis runs on the framework. Order only affects lifecycle hook order. */
exports.AEGIS_PLUGINS = [info_1.infoPlugin];
/** The Mongoose model behind the framework's Mongo store, with findOne returning a plain object. */
exports.frameworkConfigCollection = {
    findOne: (filter) => frameworkModels_1.FrameworkConfigModel.findOne(filter).select("values").lean().exec(),
    updateOne: (filter, update, options) => frameworkModels_1.FrameworkConfigModel.updateOne(filter, update, options).exec(),
    deleteMany: (filter) => frameworkModels_1.FrameworkConfigModel.deleteMany(filter).exec(),
};
function isLimitKey(key) {
    return Object.prototype.hasOwnProperty.call(premium_1.PREMIUM_LIMITS, key);
}
exports.aegisFramework = (0, mythicalpluginmk3_1.createFramework)({
    branding: { name: "Aegis", color: embedStyle_1.COLORS.brand, supportUrl: (0, links_1.supportServerUrl)() },
    customIdPrefix: "aegis",
    store: new mythicalpluginmk3_1.MongoConfigStore(exports.frameworkConfigCollection),
    plugins: exports.AEGIS_PLUGINS,
    // A settings read that fails should not break an info command; it runs with the defaults and logs a warning.
    onConfigReadError: "defaults",
    defaultCooldownMs: 1500,
    botOwnerIds: [...env_1.BOT_OWNER_IDS],
    premium: {
        isPremium: (guildId) => (0, premium_2.isPremium)(guildId),
        limit: (guildId, key, free) => (isLimitKey(key) ? (0, premium_2.premiumLimit)(guildId, key) : Promise.resolve(free)),
    },
    messages: {
        cooldown: (label, wait) => (0, executor_1.cooldownMessage)(label, wait),
        notYours: (label) => (0, componentOwner_1.notYoursMessage)(label.replace(/^\//, "")),
        staleComponent: () => expired_1.EXPIRED_COMPONENT_MESSAGE,
        guildOnly: () => "❌ This command can only be used in a server.",
    },
    logger: logger_1.logger,
    newErrorId: () => (0, errorReport_1.newErrorId)(),
});
/** After login: run plugin load and ready hooks and attach plugin events (interactions stay on the main handler). */
async function startFramework(client) {
    await exports.aegisFramework.load();
    exports.aegisFramework.attach(client);
    await exports.aegisFramework.ready(client);
}
