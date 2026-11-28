import { queueHandlers } from "./handlers/queues.handler.ts";

import type { AnyHandler } from "msw";

export const handlers = [...queueHandlers] as const satisfies AnyHandler[];
