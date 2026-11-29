import { ApolloClient, ApolloLink, InMemoryCache } from "@apollo/client";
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
  toQueuesLiveResult,
} from "#mocks/handlers/queues.handler.ts";

import { toQueueSummary } from "../_data/map-queue-data.ts";
import { QUEUES_LIVE } from "../_data/queues-live.subscription.ts";
import { getQueues } from "../_fixtures/fixture-data.ts";
import { useLiveView } from "./use-live-view.ts";

import type { QueuesLiveSubscription } from "../_data/queues-live.subscription.typegen.ts";
import type { QueueSummary } from "../_types/job-queue.ts";
import type { ReactNode } from "react";

const serverNow = "2026-11-28T12:00:00.000Z";

/** An Apollo client whose subscriptions get whatever the test sends, and a store for its socket's events. */
const createLiveHarness = () => {
  const subscribers = new Set<(result: QueuesLiveSubscription) => void>();
  const client = new ApolloClient({
    cache: new InMemoryCache(cacheOptions),
    link: new ApolloLink(
      () =>
        new Observable((observer) => {
          const emit = (data: QueuesLiveSubscription) => {
            observer.next({ data });
          };

          subscribers.add(emit);

          return () => {
            subscribers.delete(emit);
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
    send: async (result: QueuesLiveSubscription) => {
      await act(async () => {
        for (const emit of subscribers) {
          emit(result);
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
