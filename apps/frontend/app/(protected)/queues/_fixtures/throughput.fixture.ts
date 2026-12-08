import { DateTime } from "luxon";

import { THROUGHPUT_RANGES } from "../_utilities/throughput-ranges.ts";
import { FIXTURE_NOW } from "./jobs.fixture.ts";

import type {
  MetricsRetention,
  Throughput,
  ThroughputRange,
  ThroughputSlot,
} from "../_types/job-queue.ts";

const MINUTES_PER_DAY = 1440;

const retentionMinutes = {
  ONE_HOUR: 60,
  ONE_WEEK: 10_080,
  TWO_WEEKS: 20_160,
  ONE_MONTH: 80_640,
} as const satisfies Record<MetricsRetention, number>;

/** Each range's slot length in minutes, and its slot count (D39). */
const rangeSlots = {
  "1h": { slotMinutes: 1, slotCount: 60 },
  "24h": { slotMinutes: 15, slotCount: 96 },
  "7d": { slotMinutes: 60, slotCount: 168 },
  "14d": { slotMinutes: 120, slotCount: 168 },
  "30d": { slotMinutes: 240, slotCount: 180 },
} as const satisfies Record<
  ThroughputRange,
  { slotMinutes: number; slotCount: number }
>;

/** Seeds each range differently, so their samples don't look alike. */
const rangeSeeds = {
  "1h": 11,
  "24h": 23,
  "7d": 37,
  "14d": 41,
  "30d": 53,
} as const satisfies Record<ThroughputRange, number>;

const spanMinutes = (range: ThroughputRange) =>
  rangeSlots[range].slotMinutes * rangeSlots[range].slotCount;

const RANDOM_MODULUS = 2_147_483_647;

/**
 * A Park–Miller generator: a small seeded generator that gives the same numbers in [0, 1) for a seed, in plain
 * arithmetic.
 */
function createRandom(seed: number) {
  let state = seed;

  return () => {
    state = (state * 48_271) % RANDOM_MODULUS;

    return (state - 1) / (RANDOM_MODULUS - 1);
  };
}

const toIso = (epochMinutes: number) =>
  DateTime.fromMillis(epochMinutes * 60_000, { zone: "utc" }).toISO();

interface SampleThroughputOptions {
  /** The requested range. One the retention doesn't cover falls back to the longest it does, as Riven does. */
  range?: ThroughputRange;
  retention?: MetricsRetention;
  /** How far through the range recording started, from 0 (before the range) to under 1. */
  recordingStartsPart?: number;
  /** `"empty"`: recorded, but no job finished. `"none"`: nothing recorded yet. */
  status?: "data" | "empty" | "none";
  /** ISO 8601. */
  now?: string;
}

/**
 * A seeded sample of Riven's throughput, the same on every call with the same options.
 *
 * Completed jobs follow a daily cycle, and failures spike about two-thirds through the range. The slots are laid out
 * as Riven's are: each starts at a multiple of its length from the epoch, the last one holds the current minute, and
 * its minutes after now count as 0.
 */
export function sampleThroughput({
  range: requestedRange = "24h",
  retention = "TWO_WEEKS",
  recordingStartsPart = 0,
  status = "data",
  now = FIXTURE_NOW,
}: SampleThroughputOptions = {}): Throughput {
  const availableRanges = THROUGHPUT_RANGES.filter(
    (range) => spanMinutes(range) <= retentionMinutes[retention],
  );
  const range = availableRanges.includes(requestedRange)
    ? requestedRange
    : (availableRanges.at(-1) ?? "1h");
  const { slotMinutes, slotCount } = rangeSlots[range];
  const nowMinutes = Math.floor(
    DateTime.fromISO(now, { zone: "utc" }).toMillis() / 60_000,
  );
  const lastSlotStart = nowMinutes - (nowMinutes % slotMinutes);
  const firstSlotStart = lastSlotStart - (slotCount - 1) * slotMinutes;
  const firstRecorded =
    status === "none" ? slotCount : Math.round(slotCount * recordingStartsPart);
  const spikeAt = Math.round(slotCount * 0.68);
  const spikeWidth = Math.max(1, Math.round(slotCount / 60));
  const random = createRandom(rangeSeeds[range]);

  const slots = Array.from(
    { length: slotCount },
    (_, index): ThroughputSlot => {
      const start = firstSlotStart + index * slotMinutes;
      // The minutes of the slot up to now, as the ones after it count as 0
      const elapsedMinutes = Math.min(slotMinutes, nowMinutes - start + 1);
      const hourOfDay = (start % MINUTES_PER_DAY) / 60;
      const perMinute =
        7.5 * (1 + 0.55 * Math.sin(((hourOfDay - 9) / 24) * 2 * Math.PI));
      const failureRate =
        0.012 + (Math.abs(index - spikeAt) <= spikeWidth ? 0.16 : 0);
      // Drawn for every slot, so the counts don't shift with the recorded part
      const completed = Math.round(
        perMinute * elapsedMinutes * (0.75 + random() * 0.5),
      );
      const failed = Math.round(
        perMinute * elapsedMinutes * failureRate * random() * 1.6,
      );
      const recorded = index >= firstRecorded;
      const hasCounts = status === "data" && recorded;

      return {
        start: toIso(start),
        end: toIso(start + slotMinutes),
        completed: hasCounts ? completed : 0,
        failed: hasCounts ? failed : 0,
        recorded,
      };
    },
  );

  // From 0, recording started before the range, as far back as the retention goes
  const recordingSince =
    firstRecorded > 0
      ? firstSlotStart + firstRecorded * slotMinutes
      : nowMinutes - retentionMinutes[retention];

  return {
    range,
    availableRanges,
    retention,
    recordingSince: status === "none" ? null : toIso(recordingSince),
    slots,
  };
}
