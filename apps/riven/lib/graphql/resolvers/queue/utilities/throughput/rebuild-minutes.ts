/**
 * The metrics of one job type in one queue, as `Queue#getMetrics` returns them.
 */
export interface MetricsSeries {
  meta: { count: number; prevTS: number; prevCount: number };
  data: readonly number[];
}

/**
 * Jobs per minute. `counts[k]` is epoch minute `since + k`, through the current minute.
 */
export interface MinuteSeries {
  since: number;
  counts: number[];
}

/**
 * Rebuilds BullMQ's metrics list into jobs per minute, following its `collectMetrics.lua`.
 *
 * BullMQ only pushes points when a job finishes in a later minute than the last push:
 * - The jobs of `prevTS`'s minute are still in `meta`, as `count − prevCount`.
 * - The list head is the minute before `prevTS`, and each later entry is one minute older.
 * - The minutes after `prevTS`'s, up to now, had no jobs.
 *
 * The result starts no earlier than the retention allows, in case a lowered
 * retention hasn't trimmed the list yet.
 */
export function rebuildMinutes(
  { meta, data }: MetricsSeries,
  nowMinute: number,
  retentionMinutes: number,
): MinuteSeries | undefined {
  if (meta.prevTS === 0) {
    return undefined;
  }

  const head = Math.floor(meta.prevTS / 60_000);
  const since = Math.max(head - data.length, nowMinute - retentionMinutes + 1);

  const countAt = (minute: number) => {
    if (minute === head) {
      return meta.count - meta.prevCount;
    }

    return data[head - 1 - minute] ?? 0;
  };

  return {
    since,
    counts: Array.from({ length: nowMinute - since + 1 }, (_, index) =>
      countAt(since + index),
    ),
  };
}
