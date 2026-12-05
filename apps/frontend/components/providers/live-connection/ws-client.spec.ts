// @vitest-environment jsdom
// @vitest-environment-options {"url": "http://example.test/"}
import { expect, it, onTestFinished, vi } from "vitest";

import { connectAfter } from "./connect-gate.ts";
import { getConnectionStore } from "./connection-store.ts";
import { getWsClient, resetLiveConnection } from "./ws-client.ts";

/** graphql-ws waits 1000 ms plus 300 to 3000 ms of jitter before its first retry. With no jitter, that's 1300 ms. */
const firstRetryBackoffMs = 1300;

it("ignores the old client's abandoned connection attempt when reset during a retry", async () => {
  expect.hasAssertions();

  // Nothing listens on port 1, so every connection attempt fails
  vi.stubGlobal("location", new URL("http://127.0.0.1:1/"));
  vi.spyOn(Math, "random").mockReturnValue(0);

  const unhandledRejections: unknown[] = [];
  const onUnhandledRejection = (reason: unknown) => {
    unhandledRejections.push(reason);
  };

  process.on("unhandledRejection", onUnhandledRejection);

  onTestFinished(() => {
    process.off("unhandledRejection", onUnhandledRejection);
    vi.unstubAllGlobals();
  });

  const client = getWsClient();

  expect.assert(client);

  const firstAttemptClosed = new Promise((resolve) => {
    client.on("closed", resolve);
  });
  const subscription = client.iterate({ query: "subscription { ping }" });

  void subscription.next();
  await firstAttemptClosed;

  // The client is now waiting to retry. Reset it, then unsubscribe, as a story unmounting would
  resetLiveConnection();

  await subscription.return?.();

  // Once the backoff ends, graphql-ws abandons the attempt that `dispose()` waits for, as nothing is subscribed
  await new Promise((resolve) => {
    setTimeout(resolve, firstRetryBackoffMs + 200);
  });

  expect(unhandledRejections).toStrictEqual([]);
});

/** A WebSocket that can't reach Riven, or, once `isRivenUp`, one that Riven accepts. */
const createFakeSockets = () => {
  const state = { isRivenUp: false, opened: 0 };

  class FakeWebSocket {
    public static readonly CONNECTING = 0;

    public static readonly OPEN = 1;

    public static readonly CLOSING = 2;

    public static readonly CLOSED = 3;

    public readyState = FakeWebSocket.CONNECTING;

    public protocol = "graphql-transport-ws";

    public onopen: (() => void) | null = null;

    public onclose: ((event: CloseEvent) => void) | null = null;

    public onerror: ((event: Event) => void) | null = null;

    public onmessage: ((event: { data: string }) => void) | null = null;

    public constructor() {
      state.opened += 1;

      setTimeout(() => {
        if (state.isRivenUp) {
          this.readyState = FakeWebSocket.OPEN;
          this.onopen?.();
        } else {
          this.readyState = FakeWebSocket.CLOSED;
          this.onclose?.(new CloseEvent("close", { code: 1006 }));
        }
      }, 0);
    }

    public send(data: string) {
      if ((JSON.parse(data) as { type: string }).type === "connection_init") {
        setTimeout(() => {
          this.onmessage?.({
            data: JSON.stringify({ type: "connection_ack" }),
          });
        }, 0);
      }
    }

    public close() {
      this.readyState = FakeWebSocket.CLOSED;
    }
  }

  return { state, FakeWebSocket };
};

/** Subscribes, as Apollo does, and reports whether the subscription ended with an error. */
const subscribe = (client: NonNullable<ReturnType<typeof getWsClient>>) => {
  const result = { failed: false };

  client.subscribe(
    { query: "subscription { ping }" },
    {
      next: () => undefined,
      error: () => {
        result.failed = true;
      },
      complete: () => undefined,
    },
  );

  return result;
};

it("makes one attempt straight away when subscribed again after giving up", async () => {
  vi.useFakeTimers();
  vi.spyOn(Math, "random").mockReturnValue(0);

  const { state, FakeWebSocket } = createFakeSockets();

  vi.stubGlobal("location", new URL("http://riven.test/"));
  vi.stubGlobal("WebSocket", FakeWebSocket);

  onTestFinished(() => {
    resetLiveConnection();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const client = getWsClient();

  expect.assert(client);

  const store = getConnectionStore(client);

  expect.assert(store);

  // The first attempt and 5 retries, with graphql-ws's backoff of 2^n s (plus 300 ms of jitter) before each retry
  const firstSubscription = subscribe(client);

  await vi.advanceTimersByTimeAsync(70_000);

  expect(firstSubscription.failed).toBe(true);
  expect(state.opened).toBe(6);
  expect(store.getSnapshot()).toMatchObject({
    status: "disconnected",
    reconnectAttempts: 5,
  });

  // The page subscribes again once its own delay is over: graphql-ws must try straight away, and only once
  const statuses: string[] = [];

  store.subscribe(() => {
    const { status, reconnectAttempts } = store.getSnapshot();

    statuses.push(`${status} ${reconnectAttempts.toString()}`);
  });

  const secondSubscription = subscribe(client);

  await vi.advanceTimersByTimeAsync(0);

  expect(state.opened).toBe(7);

  await vi.advanceTimersByTimeAsync(60_000);

  expect(secondSubscription.failed).toBe(true);
  expect(state.opened).toBe(7);
  expect(statuses).toStrictEqual(["connecting 0", "disconnected 0"]);

  // Riven is back: the next attempt connects, and graphql-ws counts its retries afresh
  state.isRivenUp = true;

  subscribe(client);

  await vi.advanceTimersByTimeAsync(100);

  expect(state.opened).toBe(8);
  expect(store.getSnapshot()).toMatchObject({
    status: "connected",
    reconnectAttempts: 0,
  });
});

it("clears the first connection's timer when reset", async () => {
  vi.useFakeTimers();

  // A socket that never opens, so the first connection is still pending when the client is reset
  class PendingWebSocket {
    public static readonly CONNECTING = 0;

    public static readonly OPEN = 1;

    public static readonly CLOSING = 2;

    public static readonly CLOSED = 3;

    public readyState = PendingWebSocket.CONNECTING;

    public protocol = "graphql-transport-ws";

    public onopen: (() => void) | null = null;

    public onclose: ((event: CloseEvent) => void) | null = null;

    public onerror: ((event: Event) => void) | null = null;

    public onmessage: ((event: { data: string }) => void) | null = null;

    public send() {
      return undefined;
    }

    public close() {
      this.readyState = PendingWebSocket.CLOSED;
    }
  }

  vi.stubGlobal("location", new URL("http://riven.test/"));
  vi.stubGlobal("WebSocket", PendingWebSocket);

  onTestFinished(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const client = getWsClient();

  expect.assert(client);

  const store = getConnectionStore(client);

  expect.assert(store);

  subscribe(client);

  await vi.advanceTimersByTimeAsync(0);

  expect(vi.getTimerCount()).toBe(1);

  resetLiveConnection();

  expect(vi.getTimerCount()).toBe(0);

  await vi.advanceTimersByTimeAsync(10_000);

  expect(store.getSnapshot().status).toBe("connected");
});

/** A WebSocket that never opens, and counts how many were constructed. */
const createPendingSockets = () => {
  const state = { opened: 0 };

  class PendingSocket {
    public static readonly CONNECTING = 0;

    public static readonly OPEN = 1;

    public static readonly CLOSING = 2;

    public static readonly CLOSED = 3;

    public readyState = PendingSocket.CONNECTING;

    public protocol = "graphql-transport-ws";

    public onopen: (() => void) | null = null;

    public onclose: ((event: CloseEvent) => void) | null = null;

    public onerror: ((event: Event) => void) | null = null;

    public onmessage: ((event: { data: string }) => void) | null = null;

    public constructor() {
      state.opened += 1;
    }

    public send() {
      return undefined;
    }

    public close() {
      this.readyState = PendingSocket.CLOSED;
    }
  }

  return { state, PendingSocket };
};

/** Holds connections back until the test releases them, as the browser's mock worker does while it starts. */
const holdConnections = () => {
  const { promise, resolve, reject } = Promise.withResolvers<undefined>();

  connectAfter(promise);

  onTestFinished(() => {
    connectAfter(Promise.resolve());
  });

  return {
    release: () => {
      resolve(undefined);
    },
    fail: reject,
  };
};

const useBrowser = () => {
  vi.useFakeTimers();
  vi.stubGlobal("location", new URL("http://riven.test/"));

  onTestFinished(() => {
    resetLiveConnection();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
};

it("opens no WebSocket until connections are released", async () => {
  useBrowser();

  const { state, PendingSocket } = createPendingSockets();

  vi.stubGlobal("WebSocket", PendingSocket);

  const gate = holdConnections();
  const client = getWsClient();

  expect.assert(client);

  subscribe(client);

  await vi.advanceTimersByTimeAsync(1000);

  expect(state.opened).toBe(0);

  gate.release();

  await vi.advanceTimersByTimeAsync(0);

  expect(state.opened).toBe(1);
});

it("opens whichever WebSocket is global once connections are released", async () => {
  useBrowser();

  const before = createPendingSockets();

  vi.stubGlobal("WebSocket", before.PendingSocket);

  const gate = holdConnections();
  const client = getWsClient();

  expect.assert(client);

  subscribe(client);

  // As the mock worker does once it has started
  const after = createPendingSockets();

  vi.stubGlobal("WebSocket", after.PendingSocket);
  gate.release();

  await vi.advanceTimersByTimeAsync(0);

  expect(before.state.opened).toBe(0);
  expect(after.state.opened).toBe(1);
});

it("still connects when whatever held the connections back fails", async () => {
  useBrowser();

  const { state, PendingSocket } = createPendingSockets();

  vi.stubGlobal("WebSocket", PendingSocket);

  const gate = holdConnections();
  const client = getWsClient();

  expect.assert(client);

  subscribe(client);
  gate.fail(new Error("The mock worker didn't start"));

  await vi.advanceTimersByTimeAsync(0);

  expect(state.opened).toBe(1);
});
