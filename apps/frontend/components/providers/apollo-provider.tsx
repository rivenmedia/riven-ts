"use client";

import { ApolloLink, HttpLink } from "@apollo/client";
import {
  ApolloNextAppProvider,
  ApolloClient,
  InMemoryCache,
} from "@apollo/client-integration-nextjs";
import { GraphQLWsLink } from "@apollo/client/link/subscriptions";
import { OperationTypeNode } from "graphql";
import { createClient } from "graphql-ws";

import { maxReconnectAttempts } from "#components/providers/live-connection/connection-reducer.ts";
import {
  createConnectionStore,
  registerConnectionStore,
  shouldRetryConnection,
} from "#components/providers/live-connection/connection-store.ts";
import { LiveConnectionProvider } from "#components/providers/live-connection/live-connection.tsx";
import { privateEnvironment } from "#environment/private-environment.schema.ts";

import type { Client } from "graphql-ws";

const browserState: { wsClient: Client | undefined } = { wsClient: undefined };

/**
 * The browser's graphql-ws client, created on first use. Apollo's link and `LiveConnectionProvider` share it.
 *
 * Its connection events feed the store from the moment it's created, before anything subscribes.
 * Returns `null` on the server, where subscriptions aren't established.
 */
function getWsClient() {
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

  void wsClient?.dispose();
}

function makeLink() {
  const wsClient = getWsClient();

  // Subscriptions are only established in the browser, so there's no need for a WebSocket during SSR.
  // This avoids `typeof window`, which Storybook's test runner compiles as if it were on the server
  if (!wsClient) {
    return new HttpLink({ uri: `${privateEnvironment.BACKEND_URL}/graphql` });
  }

  const httpLink = new HttpLink({
    uri: new URL("/graphql", globalThis.location.href).toString(),
  });
  const wsLink = new GraphQLWsLink(wsClient);

  return ApolloLink.split(
    ({ operationType }) => operationType === OperationTypeNode.SUBSCRIPTION,
    wsLink,
    httpLink,
  );
}

function makeClient() {
  return new ApolloClient({
    cache: new InMemoryCache({
      possibleTypes: {
        MediaItem: ["Movie", "Show", "Season", "Episode"],
        ShowLikeMediaItem: ["Show", "Season", "Episode"],
      },
      typePolicies: {
        TmdbIndexerData: {
          keyFields: ["type", "id"],
        },
      },
    }),
    link: makeLink(),
  });
}

export function ApolloWrapper({ children }: React.PropsWithChildren) {
  return (
    <ApolloNextAppProvider makeClient={makeClient}>
      <LiveConnectionProvider client={getWsClient()}>
        {children}
      </LiveConnectionProvider>
    </ApolloNextAppProvider>
  );
}
