// @vitest-environment jsdom
// @vitest-environment-options {"url": "http://example.test/"}
import {
  ApolloClient,
  ApolloLink,
  CombinedGraphQLErrors,
  InMemoryCache,
} from "@apollo/client";
import { ApolloProvider } from "@apollo/client/react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { createClient } from "graphql-ws";
import { Observable } from "rxjs";
import { expect, it, onTestFinished, vi } from "vitest";

import {
  createConnectionStore,
  registerConnectionStore,
} from "#components/providers/live-connection/connection-store.ts";
import { LiveConnectionProvider } from "#components/providers/live-connection/live-connection.tsx";
import { cacheOptions } from "#lib/graphql/cache-options.ts";
import {
  queueBackendUnavailableResult,
  toQueueJobsLiveResult,
  toQueuesLiveResult,
} from "#mocks/handlers/queues.handler.ts";

import { toJobPage, toQueueSummary } from "../_data/map-queue-data.ts";
import { QUEUE_JOBS_LIVE } from "../_data/queue-jobs-live.subscription.ts";
import { QUEUES_LIVE } from "../_data/queues-live.subscription.ts";
import { getJobs, getQueue, getQueues } from "../_fixtures/fixture-data.ts";
import { useLiveView } from "./use-live-view.ts";

import type { QueueJobsLiveSubscription } from "../_data/queue-jobs-live.subscription.typegen.ts";
import type { QueuesLiveSubscription } from "../_data/queues-live.subscription.typegen.ts";
import type { JobPage, QueueSummary } from "../_types/job-queue.ts";
import type { ReactNode } from "react";

const serverNow = "2026-11-28T12:00:00.000Z";

interface LinkSubscriber {
  emit: (data: Record<string, unknown>) => void;
  fail: (error: Error) => void;
}

/** An Apollo client whose subscriptions get whatever the test sends, and a store for its socket's events. */
const createLiveHarness = () => {
  const subscribers = new Set<LinkSubscriber>();
  const client = new ApolloClient({
    cache: new InMemoryCache(cacheOptions),
    link: new ApolloLink(
      () =>
        new Observable((observer) => {
          const subscriber: LinkSubscriber = {
            emit: (data) => {
              observer.next({ data });
            },
            fail: (error) => {
              observer.error(error);
            },
          };

          subscribers.add(subscriber);

          return () => {
            subscribers.delete(subscriber);
          };
        }),
    ),
  });
  const store = createConnectionStore();
  const wsClient = registerConnectionStore(
    createClient({ url: "ws://localhost/graphql", lazy: true, on: store.on }),
    store,
  );

  onTestFinished(async () => {
    store.dispose();

    await wsClient.dispose();
  });

  const wrapper = ({ children }: { children: ReactNode }) => (
    <ApolloProvider client={client}>
      <LiveConnectionProvider client={wsClient}>
        {children}
      </LiveConnectionProvider>
    </ApolloProvider>
  );

  return {
    wrapper,
    socket: store.on,
    get subscriberCount() {
      return subscribers.size;
    },
    send: async (
      result: QueuesLiveSubscription | QueueJobsLiveSubscription,
    ) => {
      await act(async () => {
        for (const { emit } of subscribers) {
          emit(result);
        }

        await Promise.resolve();
      });
    },
    /** Ends every subscription with the error, as a socket that gave up or a GraphQL error does. */
    fail: async (error: Error) => {
      await act(async () => {
        for (const { fail } of subscribers) {
          fail(error);
        }

        await Promise.resolve();
      });
    },
  };
};

const initial: readonly QueueSummary[] = [];

const useQueuesLiveView = ({ paused }: { paused: boolean }) =>
  useLiveView({
    subscription: QUEUES_LIVE,
    variables: {},
    initial,
    serverNow,
    paused,
    select: ({ queuesLive }) =>
      queuesLive.__typename === "QueuesSnapshot"
        ? { kind: "snapshot", value: queuesLive.queues.map(toQueueSummary) }
        : { kind: "unavailable" },
  });

/** Fakes the clock and timeouts, so a test can wait out the delay before subscribing again. */
const fakeTimeouts = () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  onTestFinished(() => {
    vi.useRealTimers();
  });
};

const advance = async (milliseconds: number) => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(milliseconds);
  });
};

const socketClosed = () => new Error("Socket closed with event 1006");

/** Takes the socket through a dropped connection and on to its last retry, where graphql-ws gives up. */
const disconnect = (socket: ReturnType<typeof createLiveHarness>["socket"]) => {
  act(() => {
    socket.connecting(false);
    socket.connected(undefined, undefined, false);

    for (let retry = 0; retry < 5; retry += 1) {
      socket.closed(new CloseEvent("close", { code: 1006 }));
      socket.connecting(true);
    }

    socket.closed(new CloseEvent("close", { code: 1006 }));
  });
};

/** Fakes only the clock, so Apollo's own timers still run. */
const fakeClock = (now: string) => {
  vi.useFakeTimers({ now: new Date(now), toFake: ["Date"] });
  onTestFinished(() => {
    vi.useRealTimers();
  });
};

it("starts from the server's view and time", () => {
  const { wrapper } = createLiveHarness();
  const { result } = renderHook(useQueuesLiveView, {
    wrapper,
    initialProps: { paused: false },
  });

  expect(result.current.value).toBe(initial);
  expect(result.current.liveStatus).toStrictEqual({
    connectionStatus: "connected",
    reconnectAttempts: 0,
    maxReconnectAttempts: 5,
    lastUpdatedAt: serverNow,
  });
});

it("shows each snapshot, and when it arrived", async () => {
  fakeClock("2026-11-28T12:00:30.000Z");

  const harness = createLiveHarness();
  const { result } = renderHook(useQueuesLiveView, {
    wrapper: harness.wrapper,
    initialProps: { paused: false },
  });

  await harness.send(toQueuesLiveResult(getQueues()));

  expect(result.current.value).toStrictEqual(getQueues());
  expect(result.current.liveStatus.lastUpdatedAt).toBe(
    "2026-11-28T12:00:30.000Z",
  );
});

it("reports an error, and keeps the last snapshot, while Riven can't read Redis", async () => {
  const harness = createLiveHarness();
  const { result } = renderHook(useQueuesLiveView, {
    wrapper: harness.wrapper,
    initialProps: { paused: false },
  });

  await harness.send(toQueuesLiveResult(getQueues()));
  await harness.send({ queuesLive: queueBackendUnavailableResult });

  expect(result.current.value).toStrictEqual(getQueues());
  expect(result.current.liveStatus.connectionStatus).toBe("error");

  await harness.send(toQueuesLiveResult(getQueues()));

  expect(result.current.liveStatus.connectionStatus).toBe("connected");
});

it("follows the socket while subscribed", () => {
  const harness = createLiveHarness();
  const { result } = renderHook(useQueuesLiveView, {
    wrapper: harness.wrapper,
    initialProps: { paused: false },
  });

  act(() => {
    harness.socket.connecting(false);
    harness.socket.connected(undefined, undefined, false);
    harness.socket.closed(new CloseEvent("close", { code: 1006 }));
    harness.socket.connecting(true);
  });

  expect(result.current.liveStatus).toMatchObject({
    connectionStatus: "connecting",
    reconnectAttempts: 1,
  });
});

it("reports a first connection as connected, until it has taken 5 s", async () => {
  fakeTimeouts();

  const harness = createLiveHarness();
  const statuses: string[] = [];
  const { result } = renderHook(
    (props: { paused: boolean }) => {
      const view = useQueuesLiveView(props);

      statuses.push(view.liveStatus.connectionStatus);

      return view;
    },
    { wrapper: harness.wrapper, initialProps: { paused: false } },
  );

  act(() => {
    harness.socket.connecting(false);
  });

  await advance(4999);

  expect(statuses).not.toContain("connecting");

  await advance(1);

  expect(result.current.liveStatus).toMatchObject({
    connectionStatus: "connecting",
    reconnectAttempts: 0,
  });
});

it("unsubscribes while paused, and keeps the last snapshot", async () => {
  expect.assertions(2);

  const harness = createLiveHarness();
  const { result, rerender } = renderHook(useQueuesLiveView, {
    wrapper: harness.wrapper,
    initialProps: { paused: false },
  });

  await harness.send(toQueuesLiveResult(getQueues()));

  rerender({ paused: true });

  await waitFor(() => {
    expect(harness.subscriberCount).toBe(0);
  });

  expect(result.current.value).toStrictEqual(getQueues());
});

it("reports the idle socket while paused, even if a retry was left reconnecting", () => {
  const harness = createLiveHarness();
  const { result, rerender } = renderHook(useQueuesLiveView, {
    wrapper: harness.wrapper,
    initialProps: { paused: false },
  });

  // graphql-ws drops a pending retry without a `closed` event once nothing is subscribed
  act(() => {
    harness.socket.connecting(false);
    harness.socket.connected(undefined, undefined, false);
    harness.socket.closed(new CloseEvent("close", { code: 1006 }));
    harness.socket.connecting(true);
  });

  rerender({ paused: true });

  expect(result.current.liveStatus).toMatchObject({
    connectionStatus: "connected",
    reconnectAttempts: 0,
  });
});

it("still reports an error while paused if Riven couldn't read Redis", async () => {
  const harness = createLiveHarness();
  const { result, rerender } = renderHook(useQueuesLiveView, {
    wrapper: harness.wrapper,
    initialProps: { paused: false },
  });

  await harness.send({ queuesLive: queueBackendUnavailableResult });

  rerender({ paused: true });

  expect(result.current.liveStatus.connectionStatus).toBe("error");
});

it("reports the socket as disconnected while paused once graphql-ws has given up", () => {
  const harness = createLiveHarness();
  const { result, rerender } = renderHook(useQueuesLiveView, {
    wrapper: harness.wrapper,
    initialProps: { paused: false },
  });

  disconnect(harness.socket);
  rerender({ paused: true });

  expect(result.current.liveStatus).toMatchObject({
    connectionStatus: "disconnected",
    reconnectAttempts: 5,
  });
});

it("subscribes again after a delay once the socket gives up", async () => {
  fakeTimeouts();

  const harness = createLiveHarness();
  const { result } = renderHook(useQueuesLiveView, {
    wrapper: harness.wrapper,
    initialProps: { paused: false },
  });

  disconnect(harness.socket);

  await harness.fail(socketClosed());
  await advance(0);

  expect(harness.subscriberCount).toBe(0);
  expect(result.current.liveStatus.connectionStatus).toBe("disconnected");

  await advance(4999);

  expect(harness.subscriberCount).toBe(0);

  await advance(1);

  expect(harness.subscriberCount).toBe(1);

  await harness.send(toQueuesLiveResult(getQueues()));

  expect(result.current.value).toStrictEqual(getQueues());
});

it("subscribes again straight away when the browser comes back online", async () => {
  fakeTimeouts();

  const harness = createLiveHarness();

  renderHook(useQueuesLiveView, {
    wrapper: harness.wrapper,
    initialProps: { paused: false },
  });

  await harness.fail(socketClosed());
  await advance(0);

  expect(harness.subscriberCount).toBe(0);

  act(() => {
    globalThis.dispatchEvent(new Event("online"));
  });

  await advance(0);

  expect(harness.subscriberCount).toBe(1);
});

it("reports an error for a GraphQL error, and waits longer after each one", async () => {
  fakeTimeouts();

  const harness = createLiveHarness();
  const { result } = renderHook(useQueuesLiveView, {
    wrapper: harness.wrapper,
    initialProps: { paused: false },
  });
  const queueNotFound = () =>
    new CombinedGraphQLErrors({ errors: [{ message: "Queue not found" }] });

  await harness.fail(queueNotFound());
  await advance(0);

  expect(result.current.liveStatus.connectionStatus).toBe("error");
  expect(harness.subscriberCount).toBe(0);

  await advance(5000);

  expect(harness.subscriberCount).toBe(1);
  expect(result.current.liveStatus.connectionStatus).toBe("error");

  await harness.fail(queueNotFound());
  await advance(5000);

  expect(harness.subscriberCount).toBe(0);

  await advance(5000);

  expect(harness.subscriberCount).toBe(1);
});

it("doesn't subscribe again while paused", async () => {
  fakeTimeouts();

  const harness = createLiveHarness();
  const { rerender } = renderHook(useQueuesLiveView, {
    wrapper: harness.wrapper,
    initialProps: { paused: false },
  });

  await harness.fail(socketClosed());

  rerender({ paused: true });

  await advance(60_000);

  expect(harness.subscriberCount).toBe(0);

  rerender({ paused: false });

  await advance(0);

  expect(harness.subscriberCount).toBe(1);
});

/** The server's view, which the tests tell apart from any snapshot by identity. */
const serverJobPage: JobPage = {
  jobs: [],
  page: 1,
  pageCount: 1,
  total: 0,
  pageSize: 25,
};

const useQueueJobsLiveView = ({ page }: { page: number }) =>
  useLiveView({
    subscription: QUEUE_JOBS_LIVE,
    variables: { queueName: "process-media-item", state: "COMPLETED", page },
    initial: serverJobPage,
    serverNow,
    paused: false,
    select: ({ queueJobsLive }) =>
      queueJobsLive.__typename === "QueueJobsSnapshot"
        ? { kind: "snapshot", value: toJobPage(queueJobsLive.jobPage) }
        : { kind: "unavailable" },
  });

it("goes back to the server's view when the variables change", async () => {
  const harness = createLiveHarness();
  const queue = getQueue("process-media-item");
  const jobPage = getJobs("process-media-item", "completed", 1);

  expect.assert(queue);

  const { result, rerender } = renderHook(useQueueJobsLiveView, {
    wrapper: harness.wrapper,
    initialProps: { page: 1 },
  });

  await harness.send(toQueueJobsLiveResult(queue, jobPage));

  expect(result.current.value.jobs.map(({ id }) => id)).toStrictEqual(
    jobPage.jobs.map(({ id }) => id),
  );

  rerender({ page: 2 });

  expect(result.current.value).toBe(serverJobPage);
  expect(result.current.liveStatus.lastUpdatedAt).toBe(serverNow);
});

it("forgets a GraphQL error once the variables change", async () => {
  const harness = createLiveHarness();
  const { result, rerender } = renderHook(useQueueJobsLiveView, {
    wrapper: harness.wrapper,
    initialProps: { page: 1 },
  });

  await harness.fail(
    new CombinedGraphQLErrors({ errors: [{ message: "Queue not found" }] }),
  );

  expect(result.current.liveStatus.connectionStatus).toBe("error");

  rerender({ page: 2 });

  expect(result.current.liveStatus.connectionStatus).toBe("connected");

  // Back on the first page, the old error doesn't come back with it
  rerender({ page: 1 });

  expect(result.current.liveStatus.connectionStatus).toBe("connected");
});
