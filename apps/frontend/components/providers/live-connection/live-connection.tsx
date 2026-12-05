"use client";

import { createContext, use, useSyncExternalStore } from "react";

import { idleConnectionState } from "./connection-reducer.ts";
import { getConnectionStore } from "./connection-store.ts";

import type { LiveConnectionState } from "./connection-reducer.ts";
import type { ConnectionStore } from "./connection-store.ts";
import type { Client } from "graphql-ws";
import type { ReactNode } from "react";

/** Outside a provider (in stories, say) the connection reads as connected. */
const LiveConnectionContext =
  createContext<LiveConnectionState>(idleConnectionState);

/** Stands in for a missing client, as on the server, where there's no WebSocket. */
const idleStore: Pick<ConnectionStore, "getSnapshot" | "subscribe"> = {
  getSnapshot: () => idleConnectionState,
  subscribe: () => () => undefined,
};

/** The server renders the idle state, so hydration starts from it too, before React reads the client's store. */
const getServerSnapshot = () => idleConnectionState;

interface LiveConnectionProviderProps {
  /** The graphql-ws client, or `null` on the server. */
  client: Client | null;
  children: ReactNode;
}

/** Provides the graphql-ws client's connection state to `useLiveConnection`. */
export function LiveConnectionProvider({
  client,
  children,
}: LiveConnectionProviderProps) {
  const store = (client ? getConnectionStore(client) : undefined) ?? idleStore;
  const state = useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
    getServerSnapshot,
  );

  return (
    <LiveConnectionContext value={state}>{children}</LiveConnectionContext>
  );
}

/** The live subscriptions' connection state. */
export function useLiveConnection() {
  return use(LiveConnectionContext);
}
