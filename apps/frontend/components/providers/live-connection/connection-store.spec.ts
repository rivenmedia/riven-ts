import { createClient } from "graphql-ws";
import { expect, it, vi } from "vitest";

import { maxReconnectAttempts } from "./connection-reducer.ts";
import {
  createConnectionStore,
  shouldRetryConnection,
} from "./connection-store.ts";

const closeEvent = (code: number) => ({ code, reason: "", wasClean: false });

/** The `connected` listener ignores its socket and payload. */
const connect = (store: ReturnType<typeof createConnectionStore>) => {
  store.on.connected(undefined, undefined, false);
};

it("starts in the idle state", () => {
  expect(createConnectionStore().getSnapshot()).toStrictEqual({
    status: "connected",
    reconnectAttempts: 0,
    maxReconnectAttempts: 5,
  });
});

it("doesn't count a fresh connection as a reconnect attempt", () => {
  const store = createConnectionStore();

  connect(store);
  store.on.closed(closeEvent(1000));
  store.on.connecting(false);

  expect(store.getSnapshot()).toStrictEqual({
    status: "connecting",
    reconnectAttempts: 0,
    maxReconnectAttempts: 5,
  });
});

it("counts each retry since the last connection", () => {
  const store = createConnectionStore();

  store.on.connecting(false);
  connect(store);
  store.on.closed(closeEvent(1006));
  store.on.connecting(true);

  expect(store.getSnapshot()).toStrictEqual({
    status: "connecting",
    reconnectAttempts: 1,
    maxReconnectAttempts: 5,
  });
});

it("is disconnected once the last retry closes", () => {
  const store = createConnectionStore();

  store.on.connecting(false);
  connect(store);

  for (let retry = 0; retry < 5; retry += 1) {
    store.on.closed(closeEvent(1006));
    store.on.connecting(true);
  }

  store.on.closed(closeEvent(1006));

  expect(store.getSnapshot()).toStrictEqual({
    status: "disconnected",
    reconnectAttempts: 5,
    maxReconnectAttempts: 5,
  });
});

it("resets the retry count once connected again", () => {
  const store = createConnectionStore();

  store.on.connecting(false);
  connect(store);

  for (let retry = 0; retry < 4; retry += 1) {
    store.on.closed(closeEvent(1006));
    store.on.connecting(true);
  }

  connect(store);
  store.on.closed(closeEvent(1006));

  expect(store.getSnapshot().status).toBe("connecting");
});

it("returns to the idle state when the socket closes normally", () => {
  const store = createConnectionStore();

  store.on.connecting(false);
  connect(store);
  store.on.closed(closeEvent(1000));

  expect(store.getSnapshot()).toStrictEqual({
    status: "connected",
    reconnectAttempts: 0,
    maxReconnectAttempts: 5,
  });
});

it.for([4400, 4401, 4406, 4409, 4429, 4500, 1002])(
  "is disconnected straight away when the socket closes with the fatal code %i",
  (code) => {
    const store = createConnectionStore();

    store.on.connecting(false);
    connect(store);
    store.on.closed(closeEvent(code));

    expect(store.getSnapshot().status).toBe("disconnected");
  },
);

it.for([1001, 1006, 1012, 4403, 4408, 4499])(
  "retries when the socket closes with the code %i",
  (code) => {
    const store = createConnectionStore();

    store.on.connecting(false);
    connect(store);
    store.on.closed(closeEvent(code));

    expect(store.getSnapshot().status).toBe("connecting");
  },
);

it("notifies subscribers until they unsubscribe", () => {
  const store = createConnectionStore();
  const onChange = vi.fn<() => void>();
  const unsubscribe = store.subscribe(onChange);

  store.on.connecting(false);
  unsubscribe();
  connect(store);

  expect(onChange).toHaveBeenCalledOnce();
});

it("keeps the same snapshot until the state changes", () => {
  const store = createConnectionStore();
  const snapshot = store.getSnapshot();

  expect(store.getSnapshot()).toBe(snapshot);

  store.on.connecting(false);

  expect(store.getSnapshot()).not.toBe(snapshot);
});

it("is disconnected once a client that can't reach the server gives up", async () => {
  expect.hasAssertions();

  const store = createConnectionStore();
  const client = createClient({
    // Nothing listens on port 1, so every connection attempt fails
    url: "ws://127.0.0.1:1/graphql",
    retryAttempts: maxReconnectAttempts,
    retryWait: () => Promise.resolve(),
    shouldRetry: shouldRetryConnection,
    on: store.on,
  });

  await expect(
    client.iterate({ query: "subscription { ping }" }).next(),
  ).rejects.toBeDefined();

  await vi.waitFor(() => {
    expect(store.getSnapshot()).toStrictEqual({
      status: "disconnected",
      reconnectAttempts: 5,
      maxReconnectAttempts: 5,
    });
  });

  await client.dispose();
});

it.for([
  ["a close event", closeEvent(1006), true],
  ["a WebSocket error event", new Event("error"), true],
  [
    "an internal client error",
    new Error("First message cannot be of type next"),
    false,
  ],
] as const)(
  "decides whether to retry after %s",
  ([, errorOrCloseEvent, expected]) => {
    expect(shouldRetryConnection(errorOrCloseEvent)).toBe(expected);
  },
);
