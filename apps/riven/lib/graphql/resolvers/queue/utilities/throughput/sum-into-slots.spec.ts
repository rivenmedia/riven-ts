import { expect, it } from "vitest";

import { sumIntoSlots } from "./sum-into-slots.ts";

/**
 * A 15-minute boundary plus 7.
 */
const nowMinute = 15 * 1_960_000 + 7;

const currentSlotStart = nowMinute - 7;

/**
 * Quiet minutes from `since` through `nowMinute`, with `counts` at the given minutes.
 */
const minutes = (since: number, counts: Record<number, number> = {}) => ({
  since,
  from: since,
  counts: Array.from(
    { length: nowMinute - since + 1 },
    (_, index) => counts[since + index] ?? 0,
  ),
});

it("aligns slots to the UTC epoch and ends at the current minute", () => {
  const { slots } = sumIntoSlots(
    [{ completed: minutes(nowMinute - 30), failed: undefined }],
    "24h",
    nowMinute,
  );

  expect(slots).toHaveLength(96);

  const lastSlot = slots.at(-1);

  expect.assert(lastSlot);
  expect(lastSlot.start % 15).toBe(0);
  expect(lastSlot.start).toBeLessThanOrEqual(nowMinute);
  expect(lastSlot.end).toBeGreaterThan(nowMinute);
  expect(
    slots.slice(1).every((slot, index) => slots[index]?.end === slot.start),
  ).toBe(true);
});

it("sums queues per slot", () => {
  const previousSlotStart = currentSlotStart - 15;

  const { slots } = sumIntoSlots(
    [
      {
        completed: minutes(previousSlotStart, {
          [previousSlotStart + 14]: 2,
          [currentSlotStart]: 3,
        }),
        failed: minutes(previousSlotStart, { [currentSlotStart + 1]: 1 }),
      },
      {
        completed: minutes(previousSlotStart, {
          [previousSlotStart + 3]: 5,
          [currentSlotStart + 6]: 4,
        }),
        failed: minutes(previousSlotStart, { [previousSlotStart]: 2 }),
      },
    ],
    "24h",
    nowMinute,
  );

  expect(slots.slice(-2)).toStrictEqual([
    {
      start: previousSlotStart,
      end: currentSlotStart,
      completed: 7,
      failed: 2,
      recorded: true,
    },
    {
      start: currentSlotStart,
      end: currentSlotStart + 15,
      completed: 7,
      failed: 1,
      recorded: true,
    },
  ]);
  expect(slots.at(-3)).toStrictEqual({
    start: previousSlotStart - 15,
    end: previousSlotStart,
    completed: 0,
    failed: 0,
    recorded: false,
  });
});

it("treats a missing type as zero inside the queue's window", () => {
  const since = nowMinute - 30;

  const { slots } = sumIntoSlots(
    [{ completed: minutes(since, { [since]: 3 }), failed: undefined }],
    "1h",
    nowMinute,
  );

  const recordedSlots = slots.filter((slot) => slot.start >= since);

  expect(recordedSlots).toHaveLength(31);
  expect(
    recordedSlots.every((slot) => slot.recorded && slot.failed === 0),
  ).toBe(true);
});

it("marks slots before recording as not recorded", () => {
  const since = nowMinute - 30;

  const { slots, recordingSince } = sumIntoSlots(
    [{ completed: minutes(since, { [since]: 3 }), failed: undefined }],
    "1h",
    nowMinute,
  );

  expect(slots.slice(0, 29)).toStrictEqual(
    Array.from({ length: 29 }, (_, index) => ({
      start: nowMinute - 59 + index,
      end: nowMinute - 58 + index,
      completed: 0,
      failed: 0,
      recorded: false,
    })),
  );
  expect(slots[29]?.recorded).toBe(true);
  expect(recordingSince).toBe(since);
});

it("has no recordingSince when nothing is recorded", () => {
  const { slots, recordingSince } = sumIntoSlots(
    [{ completed: undefined, failed: undefined }],
    "24h",
    nowMinute,
  );

  expect(slots.every((slot) => !slot.recorded)).toBe(true);
  expect(recordingSince).toBeUndefined();
});

it("starts a queue's window at the earlier of its two types", () => {
  const since = nowMinute - 30;

  const { slots, recordingSince } = sumIntoSlots(
    [
      {
        completed: minutes(since + 10, { [since + 10]: 3 }),
        failed: minutes(since, { [since]: 1 }),
      },
    ],
    "1h",
    nowMinute,
  );

  // The completed series starts later, but its queue is recorded from the failed series' start
  expect(slots.find((slot) => slot.start === since)).toStrictEqual({
    start: since,
    end: since + 1,
    completed: 0,
    failed: 1,
    recorded: true,
  });
  expect(slots.find((slot) => slot.start === since - 1)?.recorded).toBe(false);
  expect(recordingSince).toBe(since);
});

it("records since the earliest start across queues", () => {
  const since = nowMinute - 30;

  const { slots, recordingSince } = sumIntoSlots(
    [
      { completed: minutes(since + 10), failed: undefined },
      { completed: minutes(since), failed: undefined },
    ],
    "1h",
    nowMinute,
  );

  expect(recordingSince).toBe(since);
  expect(slots.find((slot) => slot.start === since)?.recorded).toBe(true);
  expect(slots.find((slot) => slot.start === since - 1)?.recorded).toBe(false);
});
