import { getSessionHandler } from "./handlers/get-session.handler.ts";
import { createHasPermissionHandler } from "./handlers/has-permission.handler.ts";
import { createInstanceSetupRequiredHandler } from "./handlers/instance-status.handler.ts";
import { queueHandlers, queueLiveHandlers } from "./handlers/queues.handler.ts";

import type { AnyHandler } from "msw";

/**
 * The handlers the dev server's Node process uses: HTTP queries and mutations only.
 *
 * They include what a signed-in admin needs to reach the queue pages without Riven: the session that `proxy.ts` and
 * the layouts check, the instance setup check that `proxy.ts` makes for an admin, and the queue permissions.
 */
export const handlers = [
  getSessionHandler,
  createInstanceSetupRequiredHandler(false),
  createHasPermissionHandler({ queue: ["read", "manage"] }),
  ...queueHandlers,
] as const satisfies AnyHandler[];

/** The handlers the browser uses, which also mock the live subscriptions. */
export const browserHandlers = [
  ...handlers,
  ...queueLiveHandlers,
] as const satisfies AnyHandler[];
