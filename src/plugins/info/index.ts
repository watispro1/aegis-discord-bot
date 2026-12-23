import { definePlugin } from "djs-plugin";
import { infoConfig } from "./config";
import { pingCommand, pingRefresh } from "./ping";
import { channelOverwrites, channelinfoCommand } from "./channelinfo";

/** Utility info commands: /ping and /channelinfo, listed under General in /help. */
export const infoPlugin = definePlugin({
  name: "info",
  version: "1.0.0",
  description: "Latency and channel lookups.",
  config: infoConfig,
  meta: { category: "general" },
  commands: [pingCommand, channelinfoCommand],
  components: [pingRefresh, channelOverwrites],
});
