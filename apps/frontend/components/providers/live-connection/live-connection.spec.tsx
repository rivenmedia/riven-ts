import { createClient } from "graphql-ws";
import { act } from "react";
import { expect, it } from "vitest";

import { renderHook } from "#lib/testing/render-hook.ts";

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

it("follows the client's connection", () => {
  const store = createConnectionStore();
  const client = registerConnectionStore(
    createClient({ url: "ws://localhost/graphql", on: store.on }),
    store,
  );
  const { result } = renderHook(() => useLiveConnection(), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <LiveConnectionProvider client={client}>
        {children}
      </LiveConnectionProvider>
    ),
  });

  act(() => {
    store.on.connecting(false);
  });

  expect(result.current).toStrictEqual({
    status: "connecting",
    reconnectAttempts: 0,
    maxReconnectAttempts: 5,
  });
});
