import { queueHandlers, queueLiveHandlers } from "./handlers/queues.handler.ts";

import type { AnyHandler } from "msw";

/** The handlers the dev server's Node process uses: HTTP queries and mutations only. */
export const handlers = [...queueHandlers] as const satisfies AnyHandler[];

/** The handlers the browser uses, which also mock the live subscriptions. */
export const browserHandlers = [
  ...handlers,
  ...queueLiveHandlers,
] as const satisfies AnyHandler[];
