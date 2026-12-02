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
var __exportStar = (this && this.__exportStar) || function(m, exports) {
    for (var p in m) if (p !== "default" && !Object.prototype.hasOwnProperty.call(exports, p)) __createBinding(exports, m, p);
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.externalBackendUrl = externalBackendUrl;
exports.startAegisBackend = startAegisBackend;
exports.stopAegisBackend = stopAegisBackend;
exports.getAegisDbEngine = getAegisDbEngine;
/**
 * AegisDB Backend Service (TypeScript native implementation).
 */
const server_1 = require("./server");
__exportStar(require("./types"), exports);
__exportStar(require("./engine"), exports);
__exportStar(require("./server"), exports);
let defaultServer = null;
/** The external AegisDB the bot should use over HTTP, or "" to use the in-process engine. */
function externalBackendUrl(env = process.env) {
    return (env.AEGIS_BACKEND_URL ?? "").trim();
}
/**
 * Opens the in-process AegisDB engine once per process (plus its optional HTTP
 * listener for outside tools). Skipped, returning null, when AEGIS_BACKEND_URL
 * points the bot at an external AegisDB and no explicit config is given.
 * Throws (and stays stopped) when the secret is missing outside development or
 * the data directory is locked by another process; the bot keeps running on
 * MongoDB either way.
 */
async function startAegisBackend(config) {
    if (!config && externalBackendUrl())
        return null;
    if (!defaultServer) {
        const server = new server_1.AegisDbServer(config);
        await server.start();
        defaultServer = server;
    }
    return defaultServer;
}
async function stopAegisBackend() {
    if (defaultServer) {
        await defaultServer.stop();
        defaultServer = null;
    }
}
function getAegisDbEngine() {
    return defaultServer?.getEngine() ?? null;
}
