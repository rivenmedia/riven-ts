import { WebSocketHandler } from "msw";
import { expect, it } from "vitest";

import { server } from "./node.ts";

// The dev server's mocks would otherwise take over the real WebSocket that `proxy.ts` forwards to Riven
it("mocks no WebSocket or subscription in the dev server", () => {
  const handlers = server.listHandlers();

  expect(handlers).not.toHaveLength(0);
  expect(
    handlers.filter((handler) => handler instanceof WebSocketHandler),
  ).toStrictEqual([]);
});
