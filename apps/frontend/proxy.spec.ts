import { unstable_doesMiddlewareMatch } from "next/experimental/testing/server";
import { expect, it, vi } from "vitest";

import { config } from "./proxy.ts";

import type * as GraphQLClient from "#lib/graphql/client.ts";

// Only the matcher is under test. Apollo's RSC client only loads under the `react-server` condition.
vi.mock(import("#lib/graphql/client.ts"), () => ({
  getClient: vi.fn<typeof GraphQLClient.getClient>(),
}));

it.for(["/login", "/queues", "/graphql"])("checks the session on %s", (url) => {
  expect(unstable_doesMiddlewareMatch({ config, url })).toBe(true);
});

// A service worker's script can't be redirected, so a redirect to the login page would stop the mocks starting there
it("leaves the mock service worker's script alone", () => {
  expect(
    unstable_doesMiddlewareMatch({ config, url: "/mockServiceWorker.js" }),
  ).toBe(false);
});
