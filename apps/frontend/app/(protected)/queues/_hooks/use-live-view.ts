import { useSubscription } from "@apollo/client/react";
import { DateTime } from "luxon";
import { useState } from "react";

import { idleConnectionState } from "#components/providers/live-connection/connection-reducer.ts";
import { useLiveConnection } from "#components/providers/live-connection/live-connection.tsx";

import type { LiveStatus } from "../_types/job-queue.ts";
import type { OperationVariables, TypedDocumentNode } from "@apollo/client";

/** What a live subscription's payload means for the page: a new view, or that Riven can't read Redis. */
type LiveEmission<TValue> =
  | { kind: "snapshot"; value: TValue }
  | { kind: "unavailable" };

interface LiveViewOptions<TResult, TVariables, TValue> {
  subscription: TypedDocumentNode<TResult, TVariables>;
  /** Build these from the route, not from live data, so a live change never resubscribes. */
  variables: TVariables;
  /** The server's view, shown until the first snapshot arrives. */
  initial: TValue;
  /** ISO 8601. The server's time when it rendered `initial`. */
  serverNow: string;
  /** While paused there is no subscription, and the page keeps the last view it had. */
  paused: boolean;
  select: (result: TResult) => LiveEmission<TValue>;
}

interface LastEmission<TValue> {
  /** The variables it was sent for, so a view for other variables is never shown. */
  key: string;
  isUnavailable: boolean;
  snapshot: { value: TValue; receivedAt: string } | undefined;
}

/**
 * Starts from the server's view, then follows a live subscription (D28).
 *
 * The status is `error` while the last payload says Riven can't read Redis. Otherwise it's the socket's status,
 * except while paused: graphql-ws can leave a dropped retry at "Reconnecting" once nothing is subscribed, so a paused
 * page reports the idle socket instead, and its actions stay on.
 */
export function useLiveView<
  TResult,
  TValue,
  TVariables extends OperationVariables = OperationVariables,
>({
  subscription,
  variables,
  initial,
  serverNow,
  paused,
  select,
}: LiveViewOptions<TResult, TVariables, TValue>) {
  const connection = useLiveConnection();
  const key = JSON.stringify(variables);
  const [last, setLast] = useState<LastEmission<TValue>>();

  useSubscription(subscription, {
    variables,
    skip: paused,
    // The view is kept in state, as the hook's own data is dropped whenever the subscription is skipped
    ignoreResults: true,
    onData: ({ data: { data } }) => {
      if (!data) {
        return;
      }

      const emission = select(data);

      setLast((previous) => {
        const current = previous?.key === key ? previous : undefined;

        return emission.kind === "snapshot"
          ? {
              key,
              isUnavailable: false,
              snapshot: {
                value: emission.value,
                receivedAt: DateTime.utc().toISO(),
              },
            }
          : { key, isUnavailable: true, snapshot: current?.snapshot };
      });
    },
  });

  const current = last?.key === key ? last : undefined;
  const socket = paused ? idleConnectionState : connection;

  const liveStatus: LiveStatus = {
    connectionStatus: current?.isUnavailable ? "error" : socket.status,
    reconnectAttempts: socket.reconnectAttempts,
    maxReconnectAttempts: socket.maxReconnectAttempts,
    lastUpdatedAt: current?.snapshot?.receivedAt ?? serverNow,
  };

  return {
    value: current?.snapshot ? current.snapshot.value : initial,
    liveStatus,
  };
}
