import { expect, it } from "vitest";

import { connectionReducer } from "./connection-reducer.ts";

it("counts a connection attempt after a connection as a reconnect attempt", () => {
  expect(
    connectionReducer(
      { status: "connected", reconnectAttempts: 0, maxReconnectAttempts: 5 },
      { type: "connecting" },
    ),
  ).toStrictEqual({
    status: "connecting",
    reconnectAttempts: 1,
    maxReconnectAttempts: 5,
  });
});

it("never counts more reconnect attempts than the maximum", () => {
  expect(
    connectionReducer(
      { status: "disconnected", reconnectAttempts: 5, maxReconnectAttempts: 5 },
      { type: "connecting" },
    ),
  ).toStrictEqual({
    status: "connecting",
    reconnectAttempts: 5,
    maxReconnectAttempts: 5,
  });
});

it("resets the reconnect attempts once connected", () => {
  expect(
    connectionReducer(
      { status: "connecting", reconnectAttempts: 3, maxReconnectAttempts: 5 },
      { type: "connected" },
    ),
  ).toStrictEqual({
    status: "connected",
    reconnectAttempts: 0,
    maxReconnectAttempts: 5,
  });
});

it("is disconnected when the socket closes without a retry", () => {
  expect(
    connectionReducer(
      { status: "connecting", reconnectAttempts: 5, maxReconnectAttempts: 5 },
      { type: "closed", willRetry: false },
    ),
  ).toStrictEqual({
    status: "disconnected",
    reconnectAttempts: 5,
    maxReconnectAttempts: 5,
  });
});

it("is connecting while the socket waits to retry", () => {
  expect(
    connectionReducer(
      { status: "connected", reconnectAttempts: 0, maxReconnectAttempts: 5 },
      { type: "closed", willRetry: true },
    ),
  ).toStrictEqual({
    status: "connecting",
    reconnectAttempts: 0,
    maxReconnectAttempts: 5,
  });
});

it("is connecting once a first connection has taken too long", () => {
  expect(
    connectionReducer(
      { status: "connected", reconnectAttempts: 0, maxReconnectAttempts: 5 },
      { type: "first-connect-timed-out" },
    ),
  ).toStrictEqual({
    status: "connecting",
    reconnectAttempts: 0,
    maxReconnectAttempts: 5,
  });
});
