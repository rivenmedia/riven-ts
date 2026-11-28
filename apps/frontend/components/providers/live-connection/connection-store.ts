import {
  connectionReducer,
  idleConnectionState,
  maxReconnectAttempts,
} from "./connection-reducer.ts";

import type {
  ConnectionEvent,
  LiveConnectionState,
} from "./connection-reducer.ts";
import type {
  Client,
  EventClosedListener,
  EventConnectedListener,
  EventConnectingListener,
} from "graphql-ws";

/** Close codes that graphql-ws never retries, as listed in its `retryAttempts` docs. */
const fatalCloseCodes = new Set([
  4004, 4005, 4400, 4401, 4406, 4409, 4429, 4500,
]);

/** WebSocket close codes from 1000 to 1999 that graphql-ws still retries. */
const retryableInternalCloseCodes = new Set([
  1001, 1005, 1006, 1012, 1013, 1014,
]);

const normalClosureCode = 1000;

const closeCodeOf = (event: unknown) =>
  typeof event === "object" &&
  event !== null &&
  "code" in event &&
  typeof event.code === "number"
    ? event.code
    : undefined;

const isFatalCloseCode = (code: number) =>
  fatalCloseCodes.has(code) ||
  (code > normalClosureCode &&
    code <= 1999 &&
    !retryableInternalCloseCodes.has(code));

export interface ConnectionStore {
  /** The graphql-ws `on` listeners that feed the store. */
  on: {
    connecting: EventConnectingListener;
    connected: EventConnectedListener;
    closed: EventClosedListener;
  };
  getSnapshot: () => LiveConnectionState;
  subscribe: (onChange: () => void) => () => void;
}

/**
 * Tracks a graphql-ws client's connection for `useSyncExternalStore`.
 *
 * It counts retries the way graphql-ws does, so it knows whether a closed socket will be retried:
 * - A retry's `connecting` event adds one, and a successful connection resets the count.
 * - A close with a fatal code, or after `maxReconnectAttempts` retries, isn't retried.
 * - A normal closure (1000) is a lazy client closing its idle socket, so it returns to the idle state.
 *   If something is still subscribed, graphql-ws connects again as a fresh connection.
 */
export function createConnectionStore(): ConnectionStore {
  const listeners = new Set<() => void>();
  let state = idleConnectionState;
  let retries = 0;

  const setState = (next: LiveConnectionState) => {
    state = next;

    for (const listener of listeners) {
      listener();
    }
  };

  const dispatch = (event: ConnectionEvent) => {
    setState(connectionReducer(state, event));
  };

  return {
    on: {
      connecting: (isRetry) => {
        if (!isRetry) {
          setState({ ...idleConnectionState, status: "connecting" });

          return;
        }

        retries += 1;

        dispatch({ type: "connecting" });
      },
      connected: () => {
        retries = 0;

        dispatch({ type: "connected" });
      },
      closed: (event) => {
        const code = closeCodeOf(event);

        if (code === normalClosureCode) {
          setState(idleConnectionState);

          return;
        }

        dispatch({
          type: "closed",
          willRetry:
            code !== undefined &&
            !isFatalCloseCode(code) &&
            retries < maxReconnectAttempts,
        });
      },
    },
    getSnapshot: () => state,
    subscribe: (onChange) => {
      listeners.add(onChange);

      return () => {
        listeners.delete(onChange);
      };
    },
  };
}

const stores = new WeakMap<Client, ConnectionStore>();

/** Links a client to the store its `on` listeners feed, so `LiveConnectionProvider` can find it. */
export function registerConnectionStore(
  client: Client,
  store: ConnectionStore,
) {
  stores.set(client, store);

  return client;
}

export function getConnectionStore(client: Client) {
  return stores.get(client);
}
