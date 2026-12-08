import { useApolloClient } from "@apollo/client/react";
import { useEffect, useRef, useState } from "react";

import { logger } from "#lib/logger.ts";

import { GET_QUEUE_THROUGHPUT } from "../_data/get-queue-throughput.query.ts";
import { toThroughput } from "../_data/map-queue-data.ts";
import { toGraphQLRange } from "../_utilities/throughput-ranges.ts";

import type { ThroughputRange, ThroughputResult } from "../_types/job-queue.ts";
import type { ApolloClient } from "@apollo/client";

interface ThroughputOptions {
  /**
   * The server's result, shown until the first refetch answers. A new one starts the refetches again.
   * `undefined` for a page with no throughput, which never fetches.
   */
  initial: ThroughputResult | undefined;
  /** `undefined` sums every queue. */
  queueName: string | undefined;
  /** The range to refetch: the one `initial` shows. */
  range: ThroughputRange;
  /** While paused there are no refetches, and the page keeps the last result it had. */
  paused: boolean;
}

const REFETCH_INTERVAL_MS = 60_000;

/** Riven's throughput, or `"unavailable"` when the query fails for any reason (P1). */
const fetchThroughput = async (
  client: ApolloClient,
  queueName: string | undefined,
  range: ThroughputRange,
): Promise<ThroughputResult> => {
  try {
    const { data, error } = await client.query({
      query: GET_QUEUE_THROUGHPUT,
      variables: { queueName: queueName ?? null, range: toGraphQLRange(range) },
      fetchPolicy: "network-only",
    });

    if (error ?? !data) {
      throw error ?? new Error("Riven sent no queue throughput");
    }

    return toThroughput(data.queueThroughput);
  } catch (error) {
    logger.error("Failed to refetch the queue throughput", error);

    return "unavailable";
  }
};

/**
 * Starts from the server's throughput, then refetches it every 60 seconds while updates aren't paused (D38, P6).
 *
 * Resuming refetches straight away. A new `initial`, queue or range, such as after a range change, replaces whatever
 * the refetches found, and a refetch that answers after it is dropped.
 */
export function useThroughput({
  initial,
  queueName,
  range,
  paused,
}: ThroughputOptions) {
  const client = useApolloClient();
  // What the refetch was for, as `initial` alone can't tell two failed server renders apart
  const [refetched, setRefetched] = useState<{
    initial: ThroughputResult | undefined;
    queueName: string | undefined;
    range: ThroughputRange;
    result: ThroughputResult;
  }>();
  // Mounting doesn't refetch, as the server's result is new, but resuming does
  const wasPausedRef = useRef(paused);

  useEffect(() => {
    if (initial === undefined) {
      return;
    }

    if (paused) {
      wasPausedRef.current = true;

      return;
    }

    let isCurrent = true;
    const refetch = async () => {
      const result = await fetchThroughput(client, queueName, range);

      if (isCurrent) {
        setRefetched({ initial, queueName, range, result });
      }
    };

    if (wasPausedRef.current) {
      wasPausedRef.current = false;

      void refetch();
    }

    const interval = setInterval(() => {
      void refetch();
    }, REFETCH_INTERVAL_MS);

    return () => {
      isCurrent = false;

      clearInterval(interval);
    };
  }, [client, initial, queueName, range, paused]);

  const isForCurrentView =
    refetched !== undefined &&
    refetched.initial === initial &&
    refetched.queueName === queueName &&
    refetched.range === range;

  return isForCurrentView ? refetched.result : initial;
}
