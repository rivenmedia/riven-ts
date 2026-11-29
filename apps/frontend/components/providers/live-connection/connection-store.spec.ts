import { createClient } from "graphql-ws";
import { DateTime } from "luxon";
import { expect, it, onTestFinished, vi } from "vitest";

import { maxReconnectAttempts } from "./connection-reducer.ts";
import {
  createConnectionStore,
  retryWaitUnlessGivenUp,
  shouldRetryConnection,
} from "./connection-store.ts";

const closeEvent = (code: number) => ({ code, reason: "", wasClean: false });

/** Fakes the timers, and records every status the store goes through. */
const recordStatuses = (store: ReturnType<typeof createConnectionStore>) => {
  vi.useFakeTimers();
  onTestFinished(() => {
    store.dispose();
    vi.useRealTimers();
  });

  const statuses: string[] = [store.getSnapshot().status];

  store.subscribe(() => {
    statuses.push(store.getSnapshot().status);
  });

  return statuses;
};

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

  recordStatuses(store);

  connect(store);
  store.on.closed(closeEvent(1000));
  store.on.connecting(false);
  vi.advanceTimersByTime(5000);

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

  store.on.closed(closeEvent(1006));
  unsubscribe();
  connect(store);

  expect(onChange).toHaveBeenCalledOnce();
});

it("keeps the same snapshot until the state changes", () => {
  const store = createConnectionStore();
  const snapshot = store.getSnapshot();

  expect(store.getSnapshot()).toBe(snapshot);

  store.on.closed(closeEvent(1006));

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

it("reads a single attempt after giving up as a fresh connection", () => {
  const store = createConnectionStore();

  store.on.connecting(false);
  connect(store);

  for (let retry = 0; retry < 5; retry += 1) {
    store.on.closed(closeEvent(1006));
    store.on.connecting(true);
  }

  store.on.closed(closeEvent(1006));
  // graphql-ws still counts it as a retry, as it only resets its count on a connection
  store.on.connecting(true);

  expect(store.getSnapshot()).toStrictEqual({
    status: "connecting",
    reconnectAttempts: 0,
    maxReconnectAttempts: 5,
  });

  store.on.closed(closeEvent(1006));

  expect(store.getSnapshot().status).toBe("disconnected");
});

it("waits graphql-ws's backoff before a retry, but not once it has given up", async () => {
  vi.useFakeTimers();
  vi.spyOn(Math, "random").mockReturnValue(0);

  const waits = [2, 5].map((retries) => {
    const state = { done: false };

    void retryWaitUnlessGivenUp(retries).then(() => {
      state.done = true;
    });

    return state;
  });

  await vi.advanceTimersByTimeAsync(0);

  expect(waits.map(({ done }) => done)).toStrictEqual([false, true]);

  await vi.advanceTimersByTimeAsync(4300);

  expect(waits.map(({ done }) => done)).toStrictEqual([true, true]);

  vi.useRealTimers();
  vi.restoreAllMocks();
});

it("stays connected through a first connection that connects within 5 s", () => {
  const store = createConnectionStore();
  const statuses = recordStatuses(store);

  store.on.connecting(false);
  vi.advanceTimersByTime(4999);
  connect(store);
  vi.advanceTimersByTime(10_000);

  expect(statuses).toStrictEqual(["connected", "connected"]);
  expect(vi.getTimerCount()).toBe(0);
});

it("is connecting once a first connection has taken 5 s", () => {
  const store = createConnectionStore();
  const statuses = recordStatuses(store);

  store.on.connecting(false);
  vi.advanceTimersByTime(4999);

  expect(store.getSnapshot().status).toBe("connected");

  vi.advanceTimersByTime(1);

  expect(statuses).toStrictEqual(["connected", "connecting"]);
  expect(store.getSnapshot()).toStrictEqual({
    status: "connecting",
    reconnectAttempts: 0,
    maxReconnectAttempts: 5,
  });
});

it("is connecting straight away once a first attempt fails", () => {
  const store = createConnectionStore();
  const statuses = recordStatuses(store);

  store.on.connecting(false);
  store.on.closed(closeEvent(1006));

  expect(store.getSnapshot().status).toBe("connecting");
  expect(vi.getTimerCount()).toBe(0);

  store.on.connecting(true);

  expect(statuses).toStrictEqual(["connected", "connecting", "connecting"]);
});

it("is connecting straight away on a fresh attempt after a first attempt that failed for good", () => {
  const store = createConnectionStore();

  recordStatuses(store);

  store.on.connecting(false);
  store.on.closed(closeEvent(4500));

  expect(store.getSnapshot().status).toBe("disconnected");

  // graphql-ws doesn't count an attempt after a fatal close as a retry
  store.on.connecting(false);

  expect(store.getSnapshot().status).toBe("connecting");
  expect(vi.getTimerCount()).toBe(0);
});

it("is connecting while it reconnects after a successful connection", () => {
  const store = createConnectionStore();
  const statuses = recordStatuses(store);

  store.on.connecting(false);
  connect(store);
  store.on.closed(closeEvent(1006));
  store.on.connecting(true);

  expect(statuses).toStrictEqual([
    "connected",
    "connected",
    "connecting",
    "connecting",
  ]);
});

it("clears the first connection's timer when disposed", () => {
  const store = createConnectionStore();

  recordStatuses(store);

  store.on.connecting(false);

  expect(vi.getTimerCount()).toBe(1);

  store.dispose();

  expect(vi.getTimerCount()).toBe(0);

  vi.advanceTimersByTime(10_000);

  expect(store.getSnapshot().status).toBe("connected");
});

it("shows no connecting when a lazy socket reopens after a clean close, as between live pages", () => {
  const store = createConnectionStore();
  const statuses = recordStatuses(store);

  store.on.connecting(false);
  connect(store);
  store.on.closed(closeEvent(1000));
  vi.advanceTimersByTime(30_000);
  store.on.connecting(false);
  vi.advanceTimersByTime(4999);
  connect(store);

  expect(statuses).not.toContain("connecting");
});

it("counts the grace period's 5 s in total, across clean closes before a connection", () => {
  const store = createConnectionStore();

  recordStatuses(store);

  store.on.connecting(false);
  vi.advanceTimersByTime(3000);
  store.on.closed(closeEvent(1000));

  // Nothing is connecting while the socket is closed, so this doesn't count
  vi.advanceTimersByTime(60_000);

  expect(store.getSnapshot().status).toBe("connected");

  store.on.connecting(false);
  vi.advanceTimersByTime(1999);

  expect(store.getSnapshot().status).toBe("connected");

  vi.advanceTimersByTime(1);

  expect(store.getSnapshot().status).toBe("connecting");
});

it("stops counting a server's clean closes before a connection as live once 5 s have passed", () => {
  const store = createConnectionStore();

  recordStatuses(store);

  for (let attempt = 0; attempt < 5; attempt += 1) {
    store.on.connecting(false);
    vi.advanceTimersByTime(1000);
    store.on.closed(closeEvent(1000));
  }

  store.on.connecting(false);

  expect(store.getSnapshot().status).toBe("connecting");
  expect(vi.getTimerCount()).toBe(0);
});

it("is connecting straight away on a reopen after a failure", () => {
  const store = createConnectionStore();

  recordStatuses(store);

  store.on.connecting(false);
  connect(store);
  store.on.closed(closeEvent(4500));
  store.on.connecting(false);

  expect(store.getSnapshot().status).toBe("connecting");
  expect(vi.getTimerCount()).toBe(0);
});

it("restores the grace period once a connection after a failure closes cleanly", () => {
  const store = createConnectionStore();

  recordStatuses(store);

  store.on.connecting(false);
  store.on.closed(closeEvent(1006));
  store.on.connecting(true);
  connect(store);
  store.on.closed(closeEvent(1000));
  store.on.connecting(false);

  expect(store.getSnapshot().status).toBe("connected");

  vi.advanceTimersByTime(5000);

  expect(store.getSnapshot().status).toBe("connecting");
});

it("ignores every event once disposed", () => {
  const store = createConnectionStore();
  const onChange = vi.fn<() => void>();

  recordStatuses(store);
  store.subscribe(onChange);

  store.on.connecting(false);
  store.dispose();
  store.on.closed(closeEvent(1006));
  store.on.connecting(true);
  connect(store);
  store.on.connecting(false);

  expect(onChange).not.toHaveBeenCalled();
  expect(store.getSnapshot().status).toBe("connected");
  expect(vi.getTimerCount()).toBe(0);
});

it("is connecting straight away on a reopen once the grace period's time is all used", () => {
  const store = createConnectionStore();

  recordStatuses(store);

  store.on.connecting(false);
  // The clock moves on without the timer firing, as when the socket closes in the same instant
  vi.setSystemTime(DateTime.now().plus({ seconds: 5 }).toJSDate());
  store.on.closed(closeEvent(1000));
  store.on.connecting(false);

  expect(store.getSnapshot().status).toBe("connecting");
  expect(vi.getTimerCount()).toBe(0);
});
