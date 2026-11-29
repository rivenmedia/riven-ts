import { THROUGHPUT_RANGES } from "./throughput-ranges.ts";

import type { ThroughputRange } from "../../types/enums/throughput-range.enum.ts";
import type { MinuteSeries } from "./rebuild-minutes.ts";

export interface QueueMinutes {
  completed: MinuteSeries | undefined;
  failed: MinuteSeries | undefined;
}

/**
 * A slot of the throughput chart. `start` and `end` are epoch minutes, and `end` is exclusive.
 */
export interface Slot {
  start: number;
  end: number;
  completed: number;
  failed: number;
  recorded: boolean;
}

const countAt = (series: MinuteSeries | undefined, minute: number) =>
  series?.counts[minute - series.since] ?? 0;

/**
 * Sums the queues' minutes into the range's slots.
 *
 * - Slots start at multiples of their length from the UTC epoch, and the last
 *   one holds the current minute. Its minutes after now count as 0.
 * - A queue's window starts at the earlier of its completed and failed series.
 *   Inside it, a type with no series counts as 0.
 * - A slot is recorded when it holds a minute of any queue's window.
 */
export function sumIntoSlots(
  queues: readonly QueueMinutes[],
  range: ThroughputRange,
  nowMinute: number,
) {
  const { slotMinutes, slots: slotCount } = THROUGHPUT_RANGES[range];
  const lastStart = Math.floor(nowMinute / slotMinutes) * slotMinutes;
  const firstStart = lastStart - (slotCount - 1) * slotMinutes;

  const slots: Slot[] = Array.from({ length: slotCount }, (_, index) => {
    const start = firstStart + index * slotMinutes;

    return {
      start,
      end: start + slotMinutes,
      completed: 0,
      failed: 0,
      recorded: false,
    };
  });

  const windows = queues.flatMap(({ completed, failed }) => {
    const starts = [completed?.since, failed?.since].filter(
      (since) => since !== undefined,
    );

    return starts.length > 0
      ? [{ completed, failed, windowStart: Math.min(...starts) }]
      : [];
  });

  for (const { completed, failed, windowStart } of windows) {
    for (
      let minute = Math.max(windowStart, firstStart);
      minute <= nowMinute;
      minute++
    ) {
      const slot = slots[Math.floor((minute - firstStart) / slotMinutes)];

      if (slot) {
        slot.completed += countAt(completed, minute);
        slot.failed += countAt(failed, minute);
        slot.recorded = true;
      }
    }
  }

  const recordingSince =
    windows.length > 0
      ? Math.min(...windows.map(({ windowStart }) => windowStart))
      : undefined;

  return { slots, recordingSince };
}
