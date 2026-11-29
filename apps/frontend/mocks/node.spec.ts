import { WebSocketHandler } from "msw";
import { it as baseIt, expect } from "vitest";

import { GET_INSTANCE_SETUP_REQUIRED } from "#app/_queries/get-instance-setup-required.query.ts";
import { privateEnvironment } from "#environment/private-environment.schema.ts";
import { createClient } from "#lib/graphql/create-client.ts";

import { getSessionHandler } from "./handlers/get-session.handler.ts";
import { server } from "./node.ts";

const it = baseIt.extend("mockServer", ({}, { onCleanup }) => {
  server.listen({ onUnhandledFrame: "error" });

  onCleanup(() => {
    server.close();
  });

  return server;
});

// The dev server's mocks would otherwise take over the real WebSocket that `proxy.ts` forwards to Riven
it("mocks no WebSocket or subscription in the dev server", () => {
  const handlers = server.listHandlers();

  expect(handlers).not.toHaveLength(0);
  expect(
    handlers.filter((handler) => handler instanceof WebSocketHandler),
  ).toStrictEqual([]);
});

it("mocks the session, so mocks mode can sign in without Riven", () => {
  expect(server.listHandlers()).toContain(getSessionHandler);
});

// The auth client on the server, as `proxy.ts` and the layouts use it, asks the frontend's own origin
it("answers the session check that `proxy.ts` makes", async ({
  mockServer: _,
}) => {
  const response = await fetch(
    new URL("/api/auth/get-session", privateEnvironment.ORIGIN),
  );

  await expect(response.json()).resolves.toMatchObject({
    user: { role: "admin" },
  });
});

it("tells `proxy.ts` that the instance needs no setup", async ({
  mockServer: _,
}) => {
  const { data } = await createClient(() => null).query({
    query: GET_INSTANCE_SETUP_REQUIRED,
  });

  expect(data?.instanceStatus.setupRequired).toBe(false);
});

it.for([["read"], ["manage"]] as const)(
  "lets the mocked user %s the queues",
  async ([permission], { mockServer: _ }) => {
    const response = await fetch(
      new URL("/api/auth/admin/has-permission", privateEnvironment.ORIGIN),
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          permissions: { queue: [permission] },
          userId: "1",
        }),
      },
    );

    await expect(response.json()).resolves.toStrictEqual({ success: true });
  },
);
