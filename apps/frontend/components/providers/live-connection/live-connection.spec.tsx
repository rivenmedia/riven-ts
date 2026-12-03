// @vitest-environment jsdom
// @vitest-environment-options {"url": "http://example.test/"}
import { act, renderHook } from "@testing-library/react";
import { createClient } from "graphql-ws";
import { expect, it, onTestFinished, vi } from "vitest";

import {
  createConnectionStore,
  registerConnectionStore,
} from "./connection-store.ts";
import {
  LiveConnectionProvider,
  useLiveConnection,
} from "./live-connection.tsx";

import type { ReactNode } from "react";

it("is connected outside a provider", () => {
  const { result } = renderHook(() => useLiveConnection());

  expect(result.current).toStrictEqual({
    status: "connected",
    reconnectAttempts: 0,
    maxReconnectAttempts: 5,
  });
});

it("is connected without a client", () => {
  const { result } = renderHook(() => useLiveConnection(), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <LiveConnectionProvider client={null}>{children}</LiveConnectionProvider>
    ),
  });

  expect(result.current.status).toBe("connected");
});

/** Renders `useLiveConnection` with a store, and records the status of every render. */
const renderWithStore = () => {
  const store = createConnectionStore();
  const client = registerConnectionStore(
    createClient({ url: "ws://localhost/graphql", lazy: true, on: store.on }),
    store,
  );

  onTestFinished(async () => {
    store.dispose();

    await client.dispose();
  });

  const statuses: string[] = [];
  const { result } = renderHook(
    () => {
      const connection = useLiveConnection();

      statuses.push(connection.status);

      return connection;
    },
    {
      wrapper: ({ children }: { children: ReactNode }) => (
        <LiveConnectionProvider client={client}>
          {children}
        </LiveConnectionProvider>
      ),
    },
  );

  return { store, result, statuses };
};

it("follows the client's connection", () => {
  const { store, result } = renderWithStore();

  act(() => {
    store.on.connecting(false);
    store.on.connected(undefined, undefined, false);
    store.on.closed({ code: 1006, reason: "", wasClean: false });
    store.on.connecting(true);
  });

  expect(result.current).toStrictEqual({
    status: "connecting",
    reconnectAttempts: 1,
    maxReconnectAttempts: 5,
  });
});

it("never shows a first connection as connecting when it connects within 5 s", () => {
  vi.useFakeTimers();
  onTestFinished(() => {
    vi.useRealTimers();
  });

  const { store, statuses } = renderWithStore();

  // Each event in its own `act`, so a render in between would record a passing "connecting"
  act(() => {
    store.on.connecting(false);
  });
  act(() => {
    vi.advanceTimersByTime(4000);
  });
  act(() => {
    store.on.connected(undefined, undefined, false);
  });
  act(() => {
    vi.advanceTimersByTime(10_000);
  });

  expect(statuses).not.toContain("connecting");
});

it("shows a first connection as connecting once it has taken 5 s", () => {
  vi.useFakeTimers();
  onTestFinished(() => {
    vi.useRealTimers();
  });

  const { store, result } = renderWithStore();

  act(() => {
    store.on.connecting(false);
    vi.advanceTimersByTime(5000);
  });

  expect(result.current.status).toBe("connecting");
});

it("never shows a lazy socket's reopen after a clean close as connecting", () => {
  vi.useFakeTimers();
  onTestFinished(() => {
    vi.useRealTimers();
  });

  const { store, statuses } = renderWithStore();

  act(() => {
    store.on.connecting(false);
  });
  act(() => {
    store.on.connected(undefined, undefined, false);
  });
  act(() => {
    store.on.closed({ code: 1000, reason: "", wasClean: true });
  });
  act(() => {
    store.on.connecting(false);
  });
  act(() => {
    vi.advanceTimersByTime(4000);
  });
  act(() => {
    store.on.connected(undefined, undefined, false);
  });

  expect(statuses).not.toContain("connecting");
});
