import { expect, it } from "vitest";

import {
  THROUGHPUT_RANGES,
  fromGraphQLRange,
  parseRangeParam,
  toGraphQLRange,
} from "./throughput-ranges.ts";

import type { ThroughputRange } from "../_types/job-queue.ts";

it.for<[string | string[] | undefined, ThroughputRange | null]>([
  [undefined, "24h"],
  ["7d", "7d"],
  ["90d", null],
  [["7d", "1h"], null],
])("parses the range param %j as %j", ([value, expected]) => {
  expect(parseRangeParam(value)).toBe(expected);
});

it.for(THROUGHPUT_RANGES)("round-trips %s through GraphQL", (range) => {
  const graphQLRange = toGraphQLRange(range);

  expect.assert(graphQLRange);
  expect(fromGraphQLRange(graphQLRange)).toBe(range);
});

it("maps a null range to null", () => {
  expect(toGraphQLRange(null)).toBeNull();
});
