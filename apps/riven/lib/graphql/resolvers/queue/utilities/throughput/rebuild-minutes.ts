/**
 * The metrics of one job type in one queue, as `Queue#getMetrics` returns them.
 *
 * `data` holds only the points that were read, newest first, and `count` is how many the list holds.
 */
export interface MetricsSeries {
  meta: { count: number; prevTS: number; prevCount: number };
  data: readonly number[];
  count: number;
}

/**
 * Jobs per minute. `counts[k]` is epoch minute `from + k`, through the current minute.
 */
export interface MinuteSeries {
  /** The first minute recorded. */
  since: number;
  /** The first minute counted: `since`, or the range's start if that's later. */
  from: number;
  counts: number[];
}

/**
 * The minutes to rebuild.
 */
interface MinuteWindow {
  nowMinute: number;
  retentionMinutes: number;
  /** The first minute of the range's first slot. No earlier minute is counted. */
  rangeStart: number;
}

/**
 * Rebuilds BullMQ's metrics list into jobs per minute, following its `collectMetrics.lua`.
 *
 * BullMQ only pushes points when a job finishes in a later minute than the last push:
 * - The jobs of `prevTS`'s minute are still in `meta`, as `count − prevCount`.
 * - The list head is the minute before `prevTS`, and each later entry is one minute older.
 * - The minutes after `prevTS`'s, up to now, had no jobs.
 *
 * Recording starts at the list's oldest point, which `count` places even when only the range's points were read,
 * but no earlier than the retention allows, in case a lowered retention hasn't trimmed the list yet. Counts start at
 * the range's start, so the points before it needn't be read.
 */
export function rebuildMinutes(
  { meta, data, count }: MetricsSeries,
  { nowMinute, retentionMinutes, rangeStart }: MinuteWindow,
): MinuteSeries | undefined {
  if (meta.prevTS === 0) {
    return undefined;
  }

  const head = Math.floor(meta.prevTS / 60_000);
  const since = Math.max(head - count, nowMinute - retentionMinutes + 1);
  const from = Math.max(since, rangeStart);

  const countAt = (minute: number) => {
    if (minute === head) {
      return meta.count - meta.prevCount;
    }

    return data[head - 1 - minute] ?? 0;
  };

  return {
    since,
    from,
    counts: Array.from({ length: nowMinute - from + 1 }, (_, index) =>
      countAt(from + index),
    ),
  };
}
