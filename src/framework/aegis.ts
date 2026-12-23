/**
 * Thalor's instance of djs-plugin. Plugins listed here run next to the
 * commands in src/commands: the loader registers their commands, the
 * component router sends their customIds here, and main.ts runs their
 * lifecycle hooks. See https://github.com/watispro1/djs-plugin and its
 * docs at https://watispro1.github.io/djs-plugin/.
 */
import { createFramework, type Framework, type FrameworkHealth } from "djs-plugin";
import { MongoConfigStore, type MongoConfigCollection } from "djs-plugin/storage/mongo";
import type { Client } from "discord.js";
import { FrameworkConfigModel } from "../database/frameworkModels";
import { BOT_OWNER_IDS } from "../config/env";
import { PREMIUM_LIMITS, type PremiumLimitKey } from "../config/premium";
import { docsUrl, supportServerUrl } from "../config/links";
import { isPremium, premiumLimit } from "../services/premium";
import { COLORS, permissionName } from "../utils/embedStyle";
import { logger } from "../utils/logger";
import { newErrorId } from "../utils/errorReport";
import { cooldownMessage } from "../commands/executor";
import { notYoursMessage } from "../commands/shared/componentOwner";
import { EXPIRED_COMPONENT_MESSAGE } from "../bot/interactions/expired";
import { infoPlugin } from "../plugins/info";

/** Every plugin Thalor runs on the framework. Order only affects lifecycle hook order. */
export const AEGIS_PLUGINS = [infoPlugin] as const;

/** The Mongoose model behind the framework's Mongo store, with findOne returning a plain object. */
export const frameworkConfigCollection: MongoConfigCollection = {
  findOne: (filter) => FrameworkConfigModel.findOne(filter).select("values").lean<{ values?: unknown }>().exec(),
  updateOne: (filter, update, options) => FrameworkConfigModel.updateOne(filter, update, options).exec(),
  deleteMany: (filter) => FrameworkConfigModel.deleteMany(filter).exec(),
};

function isLimitKey(key: string): key is PremiumLimitKey {
  return Object.prototype.hasOwnProperty.call(PREMIUM_LIMITS, key);
}

export const aegisFramework: Framework = createFramework({
  branding: { name: "Thalor", color: COLORS.brand, supportUrl: supportServerUrl() },
  customIdPrefix: "aegis",
  store: new MongoConfigStore(frameworkConfigCollection),
  plugins: AEGIS_PLUGINS,
  // A settings read that fails should not break an info command; it runs with the defaults and logs a warning.
  onConfigReadError: "defaults",
  defaultCooldownMs: 1500,
  botOwnerIds: [...BOT_OWNER_IDS],
  premium: {
    isPremium: (guildId) => isPremium(guildId),
    limit: (guildId, key, free) => (isLimitKey(key) ? premiumLimit(guildId, key) : Promise.resolve(free)),
  },
  messages: {
    cooldown: (label, wait) => cooldownMessage(label, wait),
    notYours: (label) => notYoursMessage(label.replace(/^\//, "")),
    staleComponent: () => EXPIRED_COMPONENT_MESSAGE,
    guildOnly: () => "❌ This command can only be used in a server.",
    missingBotPermissions: (permissions) =>
      `❌ Thalor is missing the ${permissions.length === 1 ? "permission" : "permissions"} **${permissions.map(permissionName).join(", ")}** here.\nPermissions guide: ${docsUrl("permissions")}`,
  },
  logger,
  newErrorId: () => newErrorId(),
});

/** After login: run plugin load and ready hooks and attach plugin events (interactions stay on the main handler). */
export async function startFramework(client: Client): Promise<void> {
  await aegisFramework.load();
  aegisFramework.attach(client);
  await aegisFramework.ready(client);
  const health = aegisFramework.health();
  if (!health.ok) logger.warn(`framework: ${health.problems.join("; ")}`);
}

/** The public /health view of the plugins: counts only, no plugin names or error text. */
export interface PublicPluginHealth {
  ok: boolean;
  total: number;
  loaded: number;
  failed: number;
  errors: number;
}

export function publicPluginHealth(health: FrameworkHealth = aegisFramework.health()): PublicPluginHealth {
  return {
    ok: health.ok,
    total: health.plugins.length,
    loaded: health.plugins.filter((p) => p.status === "loaded").length,
    failed: health.plugins.filter((p) => p.status === "failed").length,
    errors: health.plugins.reduce((n, p) => n + p.errors, 0),
  };
}
