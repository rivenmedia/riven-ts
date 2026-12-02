import { MetricsTime } from "bullmq";
import z from "zod";

export const MetricsRetention = z.enum([
  "ONE_HOUR",
  "ONE_WEEK",
  "TWO_WEEKS",
  "ONE_MONTH",
]);

export type MetricsRetention = z.infer<typeof MetricsRetention>;

export const METRICS_RETENTION_MINUTES: Record<MetricsRetention, number> = {
  ONE_HOUR: MetricsTime.ONE_HOUR,
  ONE_WEEK: MetricsTime.ONE_WEEK,
  TWO_WEEKS: MetricsTime.TWO_WEEKS,
  ONE_MONTH: MetricsTime.ONE_MONTH,
};

/**
 * BullMQ's `ONE_MONTH` keeps 56 days, so it is labelled "8 weeks".
 */
export const METRICS_RETENTION_LABELS: Record<MetricsRetention, string> = {
  ONE_HOUR: "1 hour",
  ONE_WEEK: "1 week",
  TWO_WEEKS: "2 weeks",
  ONE_MONTH: "8 weeks",
};
