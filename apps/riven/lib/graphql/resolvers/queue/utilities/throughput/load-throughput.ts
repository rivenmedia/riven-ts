import { DateTime } from "luxon";

import { METRICS_RETENTION_MINUTES } from "#settings/sections/metrics-retention.schema.ts";
import { getRuntimeSettings } from "#utilities/runtime-settings.ts";

import { rebuildMinutes } from "./rebuild-minutes.ts";
import { sumIntoSlots } from "./sum-into-slots.ts";
import { availableRanges, resolveRange } from "./throughput-ranges.ts";

import type { ThroughputRange } from "../../types/enums/throughput-range.enum.ts";
import type { Queue } from "bullmq";

const toDate = (minute: number) =>
  DateTime.fromMillis(minute * 60_000).toJSDate();

/**
 * Reads the job metrics of the queues from Redis, and sums them into the slots of a range.
 *
 * @param queues The queues to sum
 * @param requested The range to use if the retention covers it, or `null` for the longest it covers
 */
export async function loadThroughput(
  queues: readonly Queue[],
  requested: ThroughputRange | null,
) {
  const { metricsRetention: retention } = getRuntimeSettings().general.queues;
  const retentionMinutes = METRICS_RETENTION_MINUTES[retention];

  const metrics = await Promise.all(
    queues.map(async (queue) =>
      Promise.all([
        queue.getMetrics("completed", 0, retentionMinutes - 1),
        queue.getMetrics("failed", 0, retentionMinutes - 1),
      ]),
    ),
  );

  // Taken after the reads, so that a job finishing during them lands in a minute
  // no later than now.
  const nowMinute = Math.floor(DateTime.now().toMillis() / 60_000);

  const range = resolveRange(requested, retention);
  const { slots, recordingSince } = sumIntoSlots(
    metrics.map(([completed, failed]) => ({
      completed: rebuildMinutes(completed, nowMinute, retentionMinutes),
      failed: rebuildMinutes(failed, nowMinute, retentionMinutes),
    })),
    range,
    nowMinute,
  );

  return {
    range,
    availableRanges: availableRanges(retention),
    retention,
    recordingSince:
      recordingSince === undefined ? null : toDate(recordingSince),
    slots: slots.map(({ start, end, completed, failed, recorded }) => ({
      start: toDate(start),
      end: toDate(end),
      completed,
      failed,
      recorded,
    })),
  };
}
