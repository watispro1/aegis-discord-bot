/**
 * Gateway wiring for anti-nuke (opt-in, src/services/antiNukeService.ts).
 * Discord sends audit log entries only with the GuildModeration intent and
 * only to servers where Thalor has View Audit Log; servers that have not
 * turned anti-nuke on cost one cached settings lookup per entry.
 */
import { Events, type Client } from "discord.js";
import { safeListener } from "../../utils/safeListener";
import { logger } from "../../utils/logger";
import { antiNukeOnAuditEntry } from "../../services/antiNukeService";

export function registerAntiNukeEvents(client: Client): void {
  client.on(
    Events.GuildAuditLogEntryCreate,
    safeListener("antiNuke:auditLogEntry", async (entry, guild) => {
      await antiNukeOnAuditEntry(entry, guild).catch((err) =>
        logger.warn(`Anti-nuke check failed in ${guild.id}:`, err),
      );
    }),
  );
}
