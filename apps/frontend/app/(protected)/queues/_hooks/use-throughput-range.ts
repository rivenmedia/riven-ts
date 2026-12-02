import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useOptimistic, useTransition } from "react";

import {
  DEFAULT_RANGE,
  parseRangeParam,
} from "../_utilities/throughput-ranges.ts";
import { useThroughput } from "./use-throughput.ts";

import type { ThroughputRange, ThroughputResult } from "../_types/job-queue.ts";
import type { Route } from "next";

interface ThroughputRangeOptions {
  /** The server's result for the URL's range, or `undefined` for a page with no throughput, which never fetches. */
  initial: ThroughputResult | undefined;
  /** `undefined` sums every queue. */
  queueName: string | undefined;
  /** While paused there are no refetches. */
  paused: boolean;
}

/** The range a throughput shows: its own, the URL's when it's unavailable, and none without one. */
function rangeOf(
  throughput: ThroughputResult | undefined,
  urlRange: ThroughputRange,
) {
  if (throughput === undefined) {
    return undefined;
  }

  return throughput === "unavailable" ? urlRange : throughput.range;
}

/**
 * A page's throughput, kept fresh by `useThroughput`, and its range, which lives in the URL's `?range=` (P6).
 *
 * Changing the range replaces the URL, keeping its other params, so the server page renders the new range.
 */
export function useThroughputRange({
  initial,
  queueName,
  paused,
}: ThroughputRangeOptions) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [isRangePending, startRangeTransition] = useTransition();
  // Riven's pick when it answered, or else the one the URL asks for
  const initialRange =
    initial === undefined || initial === "unavailable"
      ? (parseRangeParam(searchParams.get("range") ?? undefined) ??
        DEFAULT_RANGE)
      : initial.range;
  const throughput = useThroughput({
    initial,
    queueName,
    range: initialRange,
    paused,
  });
  const rangeInUse = rangeOf(throughput, initialRange);
  // The range being changed to, until the server page has rendered it
  const [shownRange, setShownRange] = useOptimistic(rangeInUse ?? initialRange);

  const changeRange = (range: ThroughputRange) => {
    startRangeTransition(() => {
      const search = new URLSearchParams(searchParams);

      if (range === DEFAULT_RANGE) {
        search.delete("range");
      } else {
        search.set("range", range);
      }

      setShownRange(range);

      const query = search.toString();

      router.replace((query ? `${pathname}?${query}` : pathname) as Route, {
        scroll: false,
      });
    });
  };

  return {
    throughput,
    /** The range the page shows, which its links keep. `undefined` without throughput. */
    rangeInUse,
    /** The range to highlight, which is the one being changed to while `isRangePending`. */
    shownRange,
    isRangePending,
    changeRange,
  };
}
