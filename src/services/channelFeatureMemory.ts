/**
 * Clears what the opt-in channel and member features (and anti-nuke) hold in memory for one
 * server (the data purge's "channelFeatureCache" step).
 */
import { stickyManager } from "./stickyService";
import { autoChannelManager } from "./autoChannelService";
import { dehoistService } from "./dehoistService";
import { antiNukeService } from "./antiNukeService";

/** Returns how many channels were dropped from the in-memory indexes. */
export function forgetChannelFeatures(guildId: string): number {
  return (
    stickyManager.forgetGuild(guildId) +
    autoChannelManager.forgetGuild(guildId) +
    dehoistService.forgetGuild(guildId) +
    antiNukeService.forgetGuild(guildId)
  );
}
