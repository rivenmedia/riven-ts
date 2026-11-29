import { METRICS_RETENTION_MINUTES } from "#settings/sections/metrics-retention.schema.ts";

import { ThroughputRange } from "../../types/enums/throughput-range.enum.ts";

import type { MetricsRetention } from "#settings/sections/metrics-retention.schema.ts";

export const THROUGHPUT_RANGES: Record<
  ThroughputRange,
  { slotMinutes: number; slots: number }
> = {
  "1h": { slotMinutes: 1, slots: 60 },
  "24h": { slotMinutes: 15, slots: 96 },
  "7d": { slotMinutes: 60, slots: 168 },
  "14d": { slotMinutes: 120, slots: 168 },
  "30d": { slotMinutes: 240, slots: 180 },
};

/**
 * The ranges the retention covers, shortest first. A range is covered when its
 * span is no longer than the retention.
 */
export function availableRanges(retention: MetricsRetention) {
  return Object.values(ThroughputRange).filter((range) => {
    const { slotMinutes, slots } = THROUGHPUT_RANGES[range];

    return slotMinutes * slots <= METRICS_RETENTION_MINUTES[retention];
  });
}

/**
 * The requested range if the retention covers it, otherwise the longest range it covers.
 */
export function resolveRange(
  requested: ThroughputRange | null,
  retention: MetricsRetention,
) {
  const allowed = availableRanges(retention);

  if (requested && allowed.includes(requested)) {
    return requested;
  }

  return allowed.at(-1) ?? ThroughputRange.ONE_HOUR;
}
