import { createClient } from "graphql-ws";

import { maxReconnectAttempts } from "./connection-reducer.ts";
import {
  createConnectionStore,
  getConnectionStore,
  registerConnectionStore,
  retryWaitUnlessGivenUp,
  shouldRetryConnection,
} from "./connection-store.ts";

import type { Client } from "graphql-ws";

const browserState: { wsClient: Client | undefined } = {
  wsClient: undefined,
};

/**
 * The browser's graphql-ws client, created on first use. Apollo's link and `LiveConnectionProvider` share it.
 *
 * Its connection events feed the store from the moment it's created, before anything subscribes.
 * Returns `null` on the server, where subscriptions aren't established.
 */
export function getWsClient() {
  if (!("window" in globalThis)) {
    return null;
  }

  if (!browserState.wsClient) {
    const wsUrl = new URL("/graphql", globalThis.location.href);

    wsUrl.protocol = wsUrl.protocol.replace(/^http/u, "ws");

    const store = createConnectionStore();

    browserState.wsClient = registerConnectionStore(
      createClient({
        url: wsUrl.toString(),
        retryAttempts: maxReconnectAttempts,
        shouldRetry: shouldRetryConnection,
        retryWait: retryWaitUnlessGivenUp,
        on: store.on,
      }),
      store,
    );
  }

  return browserState.wsClient;
}

/**
 * Disposes the browser's graphql-ws client, so the next use creates a fresh client and connection store.
 *
 * Storybook calls this between stories, next to `resetApolloClientSingletons()`, so one story's connection state and
 * retries don't carry into the next.
 */
export function resetLiveConnection() {
  const { wsClient } = browserState;

  browserState.wsClient = undefined;

  if (wsClient) {
    getConnectionStore(wsClient)?.dispose();
  }

  // `dispose()` waits for any pending connection attempt, and rejects when that attempt fails or is abandoned (as it
  // is when the old story unmounts during a retry's backoff). The old client is being thrown away, so its failure
  // doesn't matter, but leaving it unhandled would be reported as an unhandled rejection.
  void Promise.resolve(wsClient?.dispose()).catch(() => undefined);
}
