"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getTicketSettings = getTicketSettings;
exports.updateTicketSettings = updateTicketSettings;
/** Ticket settings, stored in the guild config (`tickets`). Split out of ticketService.ts. */
const configuration_1 = require("./configuration");
/** Ticket settings live in the guild config (`tickets`). */
async function getTicketSettings(guildId) {
    return (await (0, configuration_1.getGuildConfig)(guildId).catch(() => (0, configuration_1.defaultGuildConfig)(guildId))).tickets;
}
async function updateTicketSettings(guildId, patch) {
    return (await (0, configuration_1.updateGuildConfig)(guildId, { tickets: patch })).tickets;
}
