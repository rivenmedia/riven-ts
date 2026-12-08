import { METRICS_RETENTION_MINUTES } from "#settings/sections/metrics-retention.schema.ts";
import { getRuntimeSettings } from "#utilities/runtime-settings.ts";

/**
 * The BullMQ metrics options for a worker, keeping as many minutes as the retention setting.
 *
 * Reads the runtime settings, so call it only after bootstrap has loaded them.
 */
export function metricsOptions() {
  return {
    maxDataPoints:
      METRICS_RETENTION_MINUTES[
        getRuntimeSettings().general.queues.metricsRetention
      ],
  };
}
