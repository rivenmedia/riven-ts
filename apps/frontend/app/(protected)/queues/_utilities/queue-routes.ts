import { z } from "zod";

import type { JobState } from "./job-states.ts";
import type { Route } from "next";

export function queueHref(
  queueName: string,
  options: { state?: JobState; page?: number } = {},
): Route {
  const search = new URLSearchParams();

  if (options.state) {
    search.set("state", options.state);
  }

  if (options.page !== undefined && options.page > 1) {
    search.set("page", String(options.page));
  }

  const query = search.toString();

  const base = `/queues/${encodeURIComponent(queueName)}`;

  return (query ? `${base}?${query}` : base) as Route;
}

export function jobHref(queueName: string, jobId: string): Route {
  return `/queues/${encodeURIComponent(queueName)}/jobs/${encodeURIComponent(jobId)}` as Route;
}

/** Decodes a dynamic route param, returning it unchanged if malformed. */
export function decodeRouteParam(param: string): string {
  try {
    return decodeURIComponent(param);
  } catch {
    return param;
  }
}

/** GraphQL `Int` is a signed 32-bit integer. */
const MAX_PAGE = 2 ** 31 - 1;

/**
 * Parses a `page` search param into a positive integer, defaulting to 1.
 * Values above the GraphQL `Int` range are capped, so the query still runs.
 */
export function parsePageParam(value: string | string[] | undefined): number {
  const clampedValue = Math.min(MAX_PAGE, Math.max(1, Number(value)));

  return z.int().min(1).catch(1).parse(clampedValue);
}
