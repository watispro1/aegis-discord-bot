"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.clientScript = void 0;
/**
 * Client script served from /assets/site.js. Plain ES5, no dependencies.
 * Everything here is progressive: the site reads fine with it disabled.
 */
const core_1 = require("./core");
const theme_1 = require("./theme");
const commands_1 = require("./commands");
const changelog_1 = require("./changelog");
const sitePages_1 = require("./sitePages");
const widgets_1 = require("./widgets");
/* The parts are fragments of ONE IIFE (opened in core, closed in widgets) and
   share its scope, so the order below matters. */
exports.clientScript = core_1.jsCore +
    theme_1.jsTheme +
    commands_1.jsCommands +
    changelog_1.jsChangelog +
    sitePages_1.jsSitePages +
    widgets_1.jsWidgets;
