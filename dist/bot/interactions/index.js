"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.InteractionRouter = exports.componentRouter = exports.componentRoutes = void 0;
const router_1 = require("./router");
const community_1 = require("./community");
const tickets_1 = require("./tickets");
const roles_1 = require("./roles");
const verification_1 = require("./verification");
const reminders_1 = require("./reminders");
const modmail_1 = require("./modmail");
const aegis_1 = require("../../framework/aegis");
const bridge_1 = require("../../framework/bridge");
/** Every persistent component route, in match order. */
exports.componentRoutes = [
    (0, bridge_1.frameworkRoute)(aegis_1.aegisFramework),
    ...community_1.communityRoutes,
    ...tickets_1.ticketRoutes,
    ...roles_1.roleRoutes,
    ...verification_1.verificationRoutes,
    ...reminders_1.reminderRoutes,
    ...modmail_1.modmailRoutes,
];
exports.componentRouter = new router_1.InteractionRouter(exports.componentRoutes);
var router_2 = require("./router");
Object.defineProperty(exports, "InteractionRouter", { enumerable: true, get: function () { return router_2.InteractionRouter; } });
