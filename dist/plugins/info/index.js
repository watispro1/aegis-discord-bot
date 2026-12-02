"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.infoPlugin = void 0;
const mythicalpluginmk3_1 = require("mythicalpluginmk3");
const config_1 = require("./config");
const ping_1 = require("./ping");
const channelinfo_1 = require("./channelinfo");
/** Utility info commands: /ping and /channelinfo, listed under General in /help. */
exports.infoPlugin = (0, mythicalpluginmk3_1.definePlugin)({
    name: "info",
    description: "Latency and channel lookups.",
    config: config_1.infoConfig,
    meta: { category: "general" },
    commands: [ping_1.pingCommand, channelinfo_1.channelinfoCommand],
    components: [ping_1.pingRefresh, channelinfo_1.channelOverwrites],
});
