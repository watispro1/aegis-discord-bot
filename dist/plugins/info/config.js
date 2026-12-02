"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.infoConfig = void 0;
const mythicalpluginmk3_1 = require("mythicalpluginmk3");
/**
 * Per-server settings for the info plugin. The default keeps the old
 * behaviour: replies are public unless the member picks `private`.
 */
exports.infoConfig = {
    /** Used when a member leaves the `private` option out of /ping or /channelinfo. */
    privateByDefault: mythicalpluginmk3_1.field.boolean(false),
};
