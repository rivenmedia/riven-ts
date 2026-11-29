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

/**
 * The graphql-ws `shouldRetry` option that keeps the client's retries in step with the store.
 *
 * When a WebSocket can't connect, it fires `error` before `close`, and graphql-ws decides on whichever comes first.
 * Its default retries only close events, so it would give up on that `error` while the store, which sees the
 * `close` that follows, still expects a retry. This also retries the socket's error `Event`, so both decide on the
 * close event's code and the retry count. Internal client errors (an `Error`) still aren't retried, and graphql-ws
 * closes the socket with a fatal code after them.
 */
export const shouldRetryConnection = (errorOrCloseEvent: unknown) =>
  closeCodeOf(errorOrCloseEvent) !== undefined ||
  errorOrCloseEvent instanceof Event;

/** graphql-ws's own backoff before a retry: 2^retries seconds, plus 300 to 3000 ms of jitter. */
const retryBackoffMs = (retries: number) =>
  2 ** retries * 1000 +
  // Jitter that spreads out clients' retries, not anything secret
  // oxlint-disable-next-line sonarjs/pseudo-random
  Math.floor(Math.random() * (3000 - 300) + 300);

/**
 * The graphql-ws `retryWait` option, which waits before each retry.
 *
 * graphql-ws only resets its retry count on a successful connection, so after it gives up, the next subscription's
 * first attempt would wait out the backoff for the last retry (about 32 s). By then the page has already waited its
 * own delay before subscribing again (see `useLiveView`), so that attempt starts straight away. graphql-ws doesn't
 * retry it, as the count is still over `retryAttempts`.
 */
export const retryWaitUnlessGivenUp = async (retries: number) => {
  if (retries >= maxReconnectAttempts) {
    return;
  }

  await new Promise((resolve) => {
    setTimeout(resolve, retryBackoffMs(retries));
  });
};

/** How long a first connection reads as connected before it reads as "Connecting...". */
const firstConnectGraceMs = 5000;

export interface ConnectionStore {
  /** The graphql-ws `on` listeners that feed the store. */
  on: {
    connecting: EventConnectingListener;
    connected: EventConnectedListener;
    closed: EventClosedListener;
  };
  getSnapshot: () => LiveConnectionState;
  subscribe: (onChange: () => void) => () => void;
  /** Stops the store's timer. Call it once the client is disposed. */
  dispose: () => void;
}

/**
 * Tracks a graphql-ws client's connection for `useSyncExternalStore`.
 *
 * It counts retries the way graphql-ws does, so it knows whether a closed socket will be retried. That only holds for a
 * client created with `retryAttempts: maxReconnectAttempts` and `shouldRetry: shouldRetryConnection`.
 * - A retry's `connecting` event adds one, and a successful connection resets the count.
 * - A close with a fatal code, or after `maxReconnectAttempts` retries, isn't retried.
 * - Once graphql-ws has given up, the next subscription's single attempt reads as a fresh connection.
 * - A normal closure (1000) is a lazy client closing its idle socket, so it returns to the idle state.
 *   If something is still subscribed, graphql-ws connects again as a fresh connection.
 *
 * A first connection counts as live (D29): until the socket has connected or an attempt has failed, the page shows
 * fresh server data, so the store stays connected. It reads as "Connecting..." once an attempt fails, or once
 * `firstConnectGraceMs` pass without a connection. Any connection after that reads as "Connecting..." straight away.
 *
 * If every subscription ends while graphql-ws waits to retry, it drops the retry without a `closed` event, so the
 * status stays at "Reconnecting" until the next connection. Pages that pause their subscriptions show that state
 * over this one.
 */
export function createConnectionStore(): ConnectionStore {
  const listeners = new Set<() => void>();
  let state = idleConnectionState;
  let retries = 0;
  /** Nothing has connected or failed yet. */
  let isFirstConnect = true;
  let firstConnectTimeout: ReturnType<typeof setTimeout> | undefined =
    undefined;

  const clearFirstConnectTimeout = () => {
    clearTimeout(firstConnectTimeout);

    firstConnectTimeout = undefined;
  };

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
        if (!isRetry && isFirstConnect) {
          clearFirstConnectTimeout();

          firstConnectTimeout = setTimeout(() => {
            firstConnectTimeout = undefined;

            dispatch({ type: "first-connect-timed-out" });
          }, firstConnectGraceMs);

          return;
        }

        if (!isRetry) {
          setState({ ...idleConnectionState, status: "connecting" });

          return;
        }

        retries += 1;

        // After graphql-ws has given up, a new subscription makes a single attempt (see `retryWaitUnlessGivenUp`).
        // It isn't one of the 5 retries, so it reads as a fresh "Connecting..." rather than "Reconnecting (5/5)".
        if (retries > maxReconnectAttempts) {
          setState({ ...idleConnectionState, status: "connecting" });

          return;
        }

        dispatch({ type: "connecting" });
      },
      connected: () => {
        clearFirstConnectTimeout();

        isFirstConnect = false;
        retries = 0;

        dispatch({ type: "connected" });
      },
      closed: (event) => {
        const code = closeCodeOf(event);

        clearFirstConnectTimeout();

        if (code === normalClosureCode) {
          setState(idleConnectionState);

          return;
        }

        isFirstConnect = false;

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
    dispose: clearFirstConnectTimeout,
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
