import { DateTime } from "luxon";

import type { ThroughputRange, ThroughputSlot } from "../_types/job-queue.ts";

/**
 * Whether a slot, by its start in the viewer's zone, carries a tick.
 *
 * Each rule picks the slot that starts within one slot length after the tick's time, so a zone whose offset isn't a
 * multiple of the slot length (such as UTC+5:30 for 2 hour slots) still gets its ticks. In UTC, each slot starts
 * exactly on the tick's time.
 */
const tickRules = {
  // Every 10 minutes
  "1h": (start: DateTime) => start.minute % 10 === 0,
  // Every 4 hours
  "24h": (start: DateTime) => start.hour % 4 === 0 && start.minute < 15,
  // Midnight
  "7d": (start: DateTime) => start.hour < 1,
  // Midnight on odd dates
  "14d": (start: DateTime) => start.hour < 2 && start.day % 2 === 1,
  // Midnight on the 1st, 5th, 9th and so on
  "30d": (start: DateTime) => start.hour < 4 && start.day % 4 === 1,
} as const satisfies Record<ThroughputRange, (start: DateTime) => boolean>;

/** How many slots normally lie between two ticks. */
const tickSpacing = {
  "1h": 10,
  "24h": 16,
  "7d": 24,
  "14d": 24,
  "30d": 24,
} as const satisfies Record<ThroughputRange, number>;

/** Whether a range's slots are short enough to name by their time alone. */
const isTimeOfDayRange = (range: ThroughputRange) =>
  range === "1h" || range === "24h";

const inZone = (iso: string, zone: string, locale: string) =>
  DateTime.fromISO(iso, { zone, locale });

/**
 * The slots that carry a tick on the time axis.
 *
 * @param zone `"UTC"` on the server and before hydration, then the viewer's zone
 */
export function tickIndexes(
  slots: readonly ThroughputSlot[],
  range: ThroughputRange,
  zone: string,
) {
  const minGap = tickSpacing[range] / 2;
  const indexes: number[] = [];

  for (const [index, slot] of slots.entries()) {
    const previous = indexes.at(-1);

    // Month ends break the pattern, such as 31 Oct then 1 Nov, so a tick that crowds the last one is skipped
    if (
      tickRules[range](DateTime.fromISO(slot.start, { zone })) &&
      (previous === undefined || index - previous > minGap)
    ) {
      indexes.push(index);
    }
  }

  return indexes;
}

/** A tick's label: "14:00" for the hour and 24 hour ranges, "Sun 29" for 7 days, and "29 Nov" for longer. */
export function formatTickLabel(
  slot: ThroughputSlot,
  range: ThroughputRange,
  zone: string,
  locale: string,
) {
  const start = inZone(slot.start, zone, locale);

  if (isTimeOfDayRange(range)) {
    return start.toFormat("HH:mm");
  }

  return start.toFormat(range === "7d" ? "ccc d" : "d MMM");
}

/** When a slot starts: "14:00" for the hour and 24 hour ranges, and "Sun 29, 14:00" for longer. */
export function formatSlotStart(
  slot: ThroughputSlot,
  range: ThroughputRange,
  zone: string,
  locale: string,
) {
  return inZone(slot.start, zone, locale).toFormat(
    isTimeOfDayRange(range) ? "HH:mm" : "ccc d, HH:mm",
  );
}

/** A slot's time: "14:00–14:15" for the hour and 24 hour ranges, and "Sun 29, 14:00–15:00" for longer. */
export function formatSlotLabel(
  slot: ThroughputSlot,
  range: ThroughputRange,
  zone: string,
  locale: string,
) {
  const end = inZone(slot.end, zone, locale).toFormat("HH:mm");

  return `${formatSlotStart(slot, range, zone, locale)}–${end}`;
}

const NICE_STEPS = [1, 2, 2.5, 5, 10];

/** The top of a y-axis: the value rounded up to 1, 2, 2.5 or 5 times a power of 10, and at least 1. */
export function niceCeiling(value: number) {
  if (value <= 0) {
    return 1;
  }

  const power = 10 ** Math.floor(Math.log10(value));
  const step = NICE_STEPS.find((candidate) => candidate * power >= value) ?? 10;

  return step * power;
}
