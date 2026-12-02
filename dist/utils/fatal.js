"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createFatalHandler = createFatalHandler;
exports.effectiveExitCode = effectiveExitCode;
function createFatalHandler(options) {
    const setExitCode = options.setExitCode ?? ((code) => { process.exitCode = code; });
    let handling = false;
    return (kind, err) => {
        if (handling) {
            options.log.error(`${kind} while already shutting down after a fatal error (not restarting shutdown):`, err);
            return;
        }
        handling = true;
        options.log.error(`${kind}; shutting down so the process restarts clean:`, err);
        setExitCode(1);
        void options.shutdown(kind).catch((shutdownErr) => options.log.error("shutdown after a fatal error failed:", shutdownErr));
    };
}
/**
 * The exit code a finished shutdown should use: 1 when a fatal error already
 * set process.exitCode, else what the shutdown itself reported.
 */
function effectiveExitCode(shutdownCode, exitCode) {
    const pending = Number(exitCode ?? 0) || 0;
    return shutdownCode !== 0 ? shutdownCode : pending;
}
