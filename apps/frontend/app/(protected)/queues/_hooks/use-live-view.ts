import { CombinedGraphQLErrors } from "@apollo/client";
import { useSubscription } from "@apollo/client/react";
import { DateTime } from "luxon";
import { useEffect, useState } from "react";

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

/** The subscription ended without being paused: the socket gave up, or Riven answered with an error. */
interface EndedSubscription {
  key: string;
  /** Riven answered with a GraphQL error, such as an unknown queue, rather than the socket failing. */
  isGraphQLError: boolean;
  /** How many times in a row it has ended, which sets how long to wait before subscribing again. */
  failures: number;
  /** Subscribing again, so it waits for that attempt rather than scheduling another one. */
  isRetrying: boolean;
}

/** Waits 5 s before the first attempt to subscribe again, doubling up to a minute. */
const RETRY_BASE_MS = 5000;
const RETRY_MAX_MS = 60_000;

const retryDelayMs = (failures: number) =>
  Math.min(RETRY_BASE_MS * 2 ** Math.max(failures - 1, 0), RETRY_MAX_MS);

/**
 * Starts from the server's view, then follows a live subscription (D28).
 *
 * - The status is `error` while the last payload says Riven can't read Redis, or Riven answered with a GraphQL error.
 *   Otherwise it's the socket's status.
 * - While paused, a `connecting` status reads as the idle socket: graphql-ws can leave a dropped retry at
 *   "Reconnecting" once nothing is subscribed. A `disconnected` status is the socket's last real state, so it stays.
 * - Once the subscription ends, for example after graphql-ws has used up its retries, it subscribes again after a
 *   growing delay, or straight away when the browser comes back online or the tab becomes visible.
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
  const [ended, setEnded] = useState<EndedSubscription>();
  const [subscribedTo, setSubscribedTo] = useState({ key, paused });

  // New variables, or resuming, subscribe afresh, so whatever ended before no longer applies
  if (key !== subscribedTo.key || paused !== subscribedTo.paused) {
    setSubscribedTo({ key, paused });

    if (key !== subscribedTo.key || !paused) {
      setEnded(undefined);
    }
  }

  const { restart } = useSubscription(subscription, {
    variables,
    skip: paused,
    // The view is kept in state, as the hook's own data is dropped whenever the subscription is skipped
    ignoreResults: true,
    onData: ({ data: { data } }) => {
      if (!data) {
        return;
      }

      const emission = select(data);

      setEnded(undefined);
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
    onError: (error) => {
      setEnded((previous) => ({
        key,
        isGraphQLError: CombinedGraphQLErrors.is(error),
        failures: (previous?.key === key ? previous.failures : 0) + 1,
        isRetrying: false,
      }));
    },
    // An error completes the subscription too, after `onError`, so this only counts a completion on its own
    onComplete: () => {
      setEnded((previous) =>
        previous?.key === key && !previous.isRetrying
          ? previous
          : {
              key,
              isGraphQLError: false,
              failures: (previous?.key === key ? previous.failures : 0) + 1,
              isRetrying: false,
            },
      );
    },
  });

  const current = last?.key === key ? last : undefined;
  const currentEnded = ended?.key === key ? ended : undefined;
  const pendingRetry =
    !paused && currentEnded && !currentEnded.isRetrying
      ? currentEnded
      : undefined;

  useEffect(() => {
    if (!pendingRetry) {
      return;
    }

    const retry = () => {
      setEnded((previous) => previous && { ...previous, isRetrying: true });
      restart();
    };
    const retryWhenVisible = () => {
      if (document.visibilityState === "visible") {
        retry();
      }
    };
    const timeout = setTimeout(retry, retryDelayMs(pendingRetry.failures));

    globalThis.addEventListener("online", retry);
    document.addEventListener("visibilitychange", retryWhenVisible);

    return () => {
      clearTimeout(timeout);
      globalThis.removeEventListener("online", retry);
      document.removeEventListener("visibilitychange", retryWhenVisible);
    };
  }, [pendingRetry, restart]);

  const socket =
    paused && connection.status === "connecting"
      ? idleConnectionState
      : connection;

  const liveStatus: LiveStatus = {
    connectionStatus:
      current?.isUnavailable || currentEnded?.isGraphQLError
        ? "error"
        : socket.status,
    reconnectAttempts: socket.reconnectAttempts,
    maxReconnectAttempts: socket.maxReconnectAttempts,
    lastUpdatedAt: current?.snapshot?.receivedAt ?? serverNow,
  };

  return {
    value: current?.snapshot ? current.snapshot.value : initial,
    liveStatus,
  };
}
