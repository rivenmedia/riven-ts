import type { ThroughputRange as GraphQLThroughputRange } from "#app/_types/__generated__/graphql.ts";
import type { MetricsRetention, ThroughputRange } from "../_types/job-queue.ts";

/** The ranges in display order, shortest first. */
export const THROUGHPUT_RANGES = [
  "1h",
  "24h",
  "7d",
  "14d",
  "30d",
] as const satisfies readonly ThroughputRange[];

/** How each range reads in copy: the time it covers, and the length of its slots. */
export const RANGE_COPY = {
  "1h": { span: "the last hour", per: "per minute" },
  "24h": { span: "the last 24 hours", per: "per 15 minutes" },
  "7d": { span: "the last 7 days", per: "per hour" },
  "14d": { span: "the last 14 days", per: "per 2 hours" },
  "30d": { span: "the last 30 days", per: "per 4 hours" },
} as const satisfies Record<ThroughputRange, { span: string; per: string }>;

export const RETENTION_LABELS = {
  ONE_HOUR: "1 hour",
  ONE_WEEK: "1 week",
  TWO_WEEKS: "2 weeks",
  // BullMQ's month is 56 days
  ONE_MONTH: "8 weeks",
} as const satisfies Record<MetricsRetention, string>;

/** The range when the URL names none. */
export const DEFAULT_RANGE = "24h" satisfies ThroughputRange;

const isThroughputRange = (value: string): value is ThroughputRange =>
  (THROUGHPUT_RANGES as readonly string[]).includes(value);

/**
 * Parses a `range` search param, defaulting to 24 hours.
 *
 * @returns The range, or `null` for an unknown value, so Riven picks the longest range it keeps
 */
export function parseRangeParam(
  value: string | string[] | undefined,
): ThroughputRange | null {
  if (value === undefined) {
    return DEFAULT_RANGE;
  }

  return typeof value === "string" && isThroughputRange(value) ? value : null;
}

const graphQLRanges = {
  "1h": "ONE_HOUR",
  "24h": "ONE_DAY",
  "7d": "ONE_WEEK",
  "14d": "TWO_WEEKS",
  "30d": "THIRTY_DAYS",
} as const satisfies Record<ThroughputRange, GraphQLThroughputRange>;

const ranges = {
  ONE_HOUR: "1h",
  ONE_DAY: "24h",
  ONE_WEEK: "7d",
  TWO_WEEKS: "14d",
  THIRTY_DAYS: "30d",
} as const satisfies Record<GraphQLThroughputRange, ThroughputRange>;

export function toGraphQLRange(range: ThroughputRange): GraphQLThroughputRange;

export function toGraphQLRange(
  range: ThroughputRange | null,
): GraphQLThroughputRange | null;

export function toGraphQLRange(range: ThroughputRange | null) {
  return range === null ? null : graphQLRanges[range];
}

export const fromGraphQLRange = (range: GraphQLThroughputRange) =>
  ranges[range];
