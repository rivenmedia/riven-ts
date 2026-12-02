import { expect, it } from "vitest";

import { emptyJobCounts, hasJobs, sumJobCounts } from "./job-counts.ts";

it("sums no counts to the empty counts", () => {
  expect(sumJobCounts([])).toStrictEqual(emptyJobCounts());
});

it("adds counts per state", () => {
  const a = { ...emptyJobCounts(), active: 2, failed: 1 };
  const b = { ...emptyJobCounts(), active: 3, waiting: 4 };

  expect(sumJobCounts([a, b])).toStrictEqual({
    ...emptyJobCounts(),
    active: 5,
    failed: 1,
    waiting: 4,
  });
});

it("has no jobs when every count is zero", () => {
  expect(hasJobs(emptyJobCounts())).toBe(false);
});

it("has jobs when any state is counted", () => {
  expect(hasJobs({ ...emptyJobCounts(), completed: 1 })).toBe(true);
});
