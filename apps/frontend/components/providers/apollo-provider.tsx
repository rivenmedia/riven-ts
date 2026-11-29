"use client";

import { ApolloLink, HttpLink } from "@apollo/client";
import {
  ApolloNextAppProvider,
  ApolloClient,
  InMemoryCache,
} from "@apollo/client-integration-nextjs";
import { GraphQLWsLink } from "@apollo/client/link/subscriptions";
import { OperationTypeNode } from "graphql";

import { LiveConnectionProvider } from "#components/providers/live-connection/live-connection.tsx";
import { getWsClient } from "#components/providers/live-connection/ws-client.ts";
import { privateEnvironment } from "#environment/private-environment.schema.ts";
import { cacheOptions } from "#lib/graphql/cache-options.ts";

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
    // The same options as the server's client, so subscriptions (such as the queues' live views) are cached alike
    cache: new InMemoryCache(cacheOptions),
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
