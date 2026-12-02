"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.AegisDbServer = void 0;
/**
 * AegisDB engine host with an optional HTTP listener.
 *
 * The engine (which locks the data directory and replays the WAL) is opened
 * first; that alone is what the bot needs, because the bot calls the engine in
 * process (see rustClient.ts) rather than over loopback HTTP. The HTTP
 * listener on 127.0.0.1 is only for outside tools: if its port is taken the
 * engine keeps running without it. A data directory locked by another live
 * process is an error (DirLockError) and leaves this process without AegisDB.
 */
const node_http_1 = __importDefault(require("node:http"));
const engine_1 = require("./engine");
const routes_1 = require("./routes");
const auth_1 = require("./auth");
const logger_1 = require("../../utils/logger");
class AegisDbServer {
    server = null;
    engine = null;
    config;
    mode = null;
    constructor(config) {
        this.config = {
            port: config?.port ?? Number(process.env.AEGIS_DB_PORT || 4000),
            secret: config?.secret ?? process.env.AEGIS_BACKEND_SECRET ?? "",
            dataPath: config?.dataPath ?? process.env.AEGIS_DB_PATH ?? "./data/aegis-db",
        };
    }
    /** The local engine, or null when not started. */
    getEngine() {
        return this.engine;
    }
    getMode() {
        return this.mode;
    }
    isListening() {
        return this.mode === "serving";
    }
    /** The bound port (useful when started with port 0). */
    port() {
        const addr = this.server?.address();
        return addr?.port ?? this.config.port;
    }
    async start() {
        if (this.mode)
            return this.mode;
        if (!this.config.secret && !(0, auth_1.isDevEnvironment)()) {
            throw new Error("AEGIS_BACKEND_SECRET must be set outside development; AegisDB not started.");
        }
        this.engine = new engine_1.AegisDbEngine(this.config.dataPath);
        const engine = this.engine;
        const server = node_http_1.default.createServer((req, res) => (0, routes_1.handleAegisDbRequest)(req, res, engine, this.config));
        const bound = await new Promise((resolve) => {
            const onError = (err) => {
                server.off("listening", onListening);
                logger_1.logger.warn(`AegisDB: HTTP listener not started on port ${this.config.port} (${err.code ?? err.message}); the engine still runs in process.`);
                resolve(false);
            };
            const onListening = () => {
                server.off("error", onError);
                resolve(true);
            };
            server.once("error", onError);
            server.once("listening", onListening);
            server.listen(this.config.port, "127.0.0.1");
        });
        if (bound) {
            this.server = server;
            server.on("error", (err) => logger_1.logger.error("AegisDB HTTP server error:", err));
            this.mode = "serving";
            logger_1.logger.info(`AegisDB (TypeScript engine) open; HTTP on http://127.0.0.1:${this.port()}`);
        }
        else {
            this.mode = "embedded";
        }
        return this.mode;
    }
    async stop() {
        const server = this.server;
        this.server = null;
        if (server) {
            await new Promise((resolve) => {
                server.close(() => resolve());
                server.closeAllConnections?.();
            });
        }
        this.engine?.close();
        this.engine = null;
        this.mode = null;
    }
}
exports.AegisDbServer = AegisDbServer;
