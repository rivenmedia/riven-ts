import { DateTime } from "luxon";
import { expect, it } from "vitest";

import { sampleThroughput } from "../_fixtures/throughput.fixture.ts";
import {
  formatSlotLabel,
  formatSlotStart,
  formatTickLabel,
  niceCeiling,
  tickIndexes,
} from "./throughput-axis.ts";

import type { ThroughputRange } from "../_types/job-queue.ts";

const NOW = "2026-11-29T14:07:00Z";

const slotsOf = (range: ThroughputRange, now = NOW) =>
  sampleThroughput({ range, now, retention: "ONE_MONTH" }).slots;

const startsAt = (range: ThroughputRange, zone: string, now = NOW) => {
  const slots = slotsOf(range, now);

  return tickIndexes(slots, range, zone).map((index) => {
    const slot = slots[index];

    expect.assert(slot);

    return DateTime.fromISO(slot.start, { zone }).toFormat("dd HH:mm");
  });
};

it("ticks the 24 hour range every 4 hours in UTC", () => {
  expect(startsAt("24h", "UTC")).toStrictEqual([
    "28 16:00",
    "28 20:00",
    "29 00:00",
    "29 04:00",
    "29 08:00",
    "29 12:00",
  ]);
});

it("ticks the 24 hour range on the hours of the viewer's zone", () => {
  const slots = slotsOf("24h");

  expect(tickIndexes(slots, "24h", "Asia/Kolkata")).not.toStrictEqual(
    tickIndexes(slots, "24h", "UTC"),
  );
  expect(startsAt("24h", "Asia/Kolkata")).toStrictEqual([
    "28 20:00",
    "29 00:00",
    "29 04:00",
    "29 08:00",
    "29 12:00",
    "29 16:00",
  ]);
});

it("ticks the hour range every 10 minutes", () => {
  expect(startsAt("1h", "UTC")).toStrictEqual([
    "29 13:10",
    "29 13:20",
    "29 13:30",
    "29 13:40",
    "29 13:50",
    "29 14:00",
  ]);
});

it("ticks the 7 day range at midnight", () => {
  expect(startsAt("7d", "UTC")).toStrictEqual([
    "23 00:00",
    "24 00:00",
    "25 00:00",
    "26 00:00",
    "27 00:00",
    "28 00:00",
    "29 00:00",
  ]);
});

it("ticks the 14 day range at midnight on odd dates", () => {
  expect(startsAt("14d", "UTC")).toStrictEqual([
    "17 00:00",
    "19 00:00",
    "21 00:00",
    "23 00:00",
    "25 00:00",
    "27 00:00",
    "29 00:00",
  ]);
});

it.for<[ThroughputRange, string]>([
  ["14d", "Asia/Kolkata"],
  ["14d", "Europe/Paris"],
  ["7d", "Asia/Kolkata"],
  ["30d", "UTC"],
  ["30d", "Asia/Kolkata"],
])("ticks the %s range in %s", ([range, zone]) => {
  expect(tickIndexes(slotsOf(range), range, zone)).not.toHaveLength(0);
});

it("ticks the 30 day range early on dates 4 apart", () => {
  expect(startsAt("30d", "UTC")).toStrictEqual([
    "01 00:00",
    "05 00:00",
    "09 00:00",
    "13 00:00",
    "17 00:00",
    "21 00:00",
    "25 00:00",
    "29 00:00",
  ]);
});

it("labels a 24 hour slot with its start and end times", () => {
  const slot = slotsOf("24h").at(-1);

  expect.assert(slot);
  expect(formatSlotLabel(slot, "24h", "UTC", "en-GB")).toBe("14:00–14:15");
});

it("labels a 7 day slot with its day", () => {
  const slot = slotsOf("7d").at(-1);

  expect.assert(slot);
  expect(formatSlotLabel(slot, "7d", "UTC", "en-GB")).toBe(
    "Sun 29, 14:00–15:00",
  );
});

it("labels a slot in the viewer's zone", () => {
  const slot = slotsOf("24h").at(-1);

  expect.assert(slot);
  expect(formatSlotLabel(slot, "24h", "Asia/Kolkata", "en-GB")).toBe(
    "19:30–19:45",
  );
});

it.for<[ThroughputRange, string, string]>([
  ["24h", "14:00", "14:00"],
  ["7d", "Sun 29", "Sun 29, 14:00"],
  ["30d", "29 Nov", "Sun 29, 12:00"],
])("labels the last %s slot's tick %j and start %j", ([range, tick, start]) => {
  const slot = slotsOf(range).at(-1);

  expect.assert(slot);
  expect(formatTickLabel(slot, range, "UTC", "en-GB")).toBe(tick);
  expect(formatSlotStart(slot, range, "UTC", "en-GB")).toBe(start);
});

it.for<[number, number]>([
  [0, 1],
  [3, 5],
  [12, 20],
  [21, 25],
  [180, 200],
  [999, 1000],
])("rounds %d up to the nice value %d", ([value, expected]) => {
  expect(niceCeiling(value)).toBe(expected);
});

it("skips the 14 day tick that crowds the last one at a month end", () => {
  // 31 Oct and 1 Nov are both odd, but only 12 slots apart
  expect(startsAt("14d", "UTC", "2026-11-02T10:00:00Z")).toStrictEqual([
    "21 00:00",
    "23 00:00",
    "25 00:00",
    "27 00:00",
    "29 00:00",
    "31 00:00",
  ]);
});

it("skips the 30 day tick that crowds the last one at a month end", () => {
  // 29 Nov and 1 Dec are 12 slots apart
  expect(startsAt("30d", "UTC", "2026-12-02T10:00:00Z")).toStrictEqual([
    "05 00:00",
    "09 00:00",
    "13 00:00",
    "17 00:00",
    "21 00:00",
    "25 00:00",
    "29 00:00",
  ]);
});
