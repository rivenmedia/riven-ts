import { expect, it } from "vitest";

import { sampleThroughput } from "./throughput.fixture.ts";

it("returns the same slots on every call", () => {
  expect(sampleThroughput().slots).toStrictEqual(sampleThroughput().slots);
});

it("falls back to the longest range the retention covers", () => {
  const throughput = sampleThroughput({ range: "30d", retention: "TWO_WEEKS" });

  expect(throughput.range).toBe("14d");
  expect(throughput.availableRanges).toStrictEqual(["1h", "24h", "7d", "14d"]);
});

it("lays the slots out as Riven does, the last holding the current minute", () => {
  const { slots } = sampleThroughput({
    range: "24h",
    now: "2026-11-26T14:02:00.000Z",
  });

  expect(slots).toHaveLength(96);
  expect(slots.at(-1)).toMatchObject({
    start: "2026-11-26T14:00:00.000Z",
    end: "2026-11-26T14:15:00.000Z",
  });
  expect(slots[0]?.start).toBe("2026-11-25T14:15:00.000Z");
});

it("records nothing with no recording", () => {
  const throughput = sampleThroughput({ status: "none" });

  expect(throughput.recordingSince).toBeNull();
  expect(throughput.slots.some((slot) => slot.recorded)).toBe(false);
});
