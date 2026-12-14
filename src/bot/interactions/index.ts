import { InteractionRouter, type ComponentRoute } from "./router";
import { communityRoutes } from "./community";
import { ticketRoutes } from "./tickets";
import { roleRoutes } from "./roles";
import { verificationRoutes } from "./verification";
import { reminderRoutes } from "./reminders";
import { modmailRoutes } from "./modmail";
import { topggRoutes } from "./topgg";
import { aegisFramework } from "../../framework/aegis";
import { frameworkRoute } from "../../framework/bridge";

/** Every persistent component route, in match order. */
export const componentRoutes: readonly ComponentRoute[] = [
  frameworkRoute(aegisFramework),
  ...communityRoutes,
  ...ticketRoutes,
  ...roleRoutes,
  ...verificationRoutes,
  ...reminderRoutes,
  ...modmailRoutes,
  ...topggRoutes,
];

export const componentRouter = new InteractionRouter(componentRoutes);

export { InteractionRouter } from "./router";
export type { ComponentInteraction, ComponentRoute } from "./router";
