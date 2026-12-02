import { field } from "mythicalpluginmk3";

/**
 * Per-server settings for the info plugin. The default keeps the old
 * behaviour: replies are public unless the member picks `private`.
 */
export const infoConfig = {
  /** Used when a member leaves the `private` option out of /ping or /channelinfo. */
  privateByDefault: field.boolean(false),
};

export type InfoConfig = typeof infoConfig;
