import { expect, it } from "vitest";

import { METRICS_RETENTION_MINUTES } from "#settings/sections/metrics-retention.schema.ts";

import { rebuildMinutes } from "./rebuild-minutes.ts";
import { rangeStart } from "./throughput-ranges.ts";

const nowMinute = 29_000_000;

/**
 * A week of retention, rebuilt for the 7 day range, which covers every minute these tests use.
 */
const weekWindow = {
  nowMinute,
  retentionMinutes: METRICS_RETENTION_MINUTES.ONE_WEEK,
  rangeStart: rangeStart("7d", nowMinute),
};

/**
 * A timestamp part-way through epoch minute `minute`, so the floor is exercised.
 */
const inMinute = (minute: number) => minute * 60_000 + 12_345;

it("returns nothing before the first job", () => {
  expect(
    rebuildMinutes(
      { meta: { count: 0, prevTS: 0, prevCount: 0 }, data: [], count: 0 },
      weekWindow,
    ),
  ).toBeUndefined();
});

it("counts the current minute from meta", () => {
  expect(
    rebuildMinutes(
      {
        meta: { count: 7, prevTS: inMinute(nowMinute), prevCount: 4 },
        data: [],
        count: 0,
      },
      weekWindow,
    ),
  ).toStrictEqual({ since: nowMinute, from: nowMinute, counts: [3] });
});

it("puts the list head in the minute before prevTS", () => {
  expect(
    rebuildMinutes(
      {
        meta: { count: 9, prevTS: inMinute(nowMinute), prevCount: 9 },
        data: [2, 0, 5],
        count: 3,
      },
      weekWindow,
    ),
  ).toStrictEqual({
    since: nowMinute - 3,
    from: nowMinute - 3,
    counts: [5, 0, 2, 0],
  });
});

it("fills quiet minutes up to now with zeros", () => {
  const result = rebuildMinutes(
    {
      meta: { count: 6, prevTS: inMinute(nowMinute - 90), prevCount: 5 },
      data: [4],
      count: 1,
    },
    weekWindow,
  );

  expect.assert(result);
  expect(result.counts).toHaveLength(92);
  expect(result.counts[0]).toBe(4);
  expect(result.counts[1]).toBe(1);
  expect(result.counts.slice(2).every((count) => count === 0)).toBe(true);
});

it("ignores points older than the retention", () => {
  const result = rebuildMinutes(
    {
      meta: { count: 100, prevTS: inMinute(nowMinute), prevCount: 100 },
      data: Array.from({ length: 100 }, () => 1),
      count: 100,
    },
    { nowMinute, retentionMinutes: 60, rangeStart: nowMinute - 59 },
  );

  expect.assert(result);
  expect(result.since).toBe(nowMinute - 59);
  expect(result.counts).toHaveLength(60);
});

it("records since the list's oldest point when only the range's points are read", () => {
  expect(
    rebuildMinutes(
      {
        meta: { count: 9, prevTS: inMinute(nowMinute), prevCount: 8 },
        // The newest 3 of the list's 500 points
        data: [2, 0, 5],
        count: 500,
      },
      { ...weekWindow, rangeStart: nowMinute - 3 },
    ),
  ).toStrictEqual({
    since: nowMinute - 500,
    from: nowMinute - 3,
    counts: [5, 0, 2, 1],
  });
});
