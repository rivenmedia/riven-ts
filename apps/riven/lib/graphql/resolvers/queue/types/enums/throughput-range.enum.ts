import { registerEnumType } from "type-graphql";

/**
 * The time ranges of the throughput chart, keyed by their GraphQL names. The
 * values are the `?range=` search parameter.
 */
export const ThroughputRange = {
  ONE_HOUR: "1h",
  ONE_DAY: "24h",
  ONE_WEEK: "7d",
  TWO_WEEKS: "14d",
  THIRTY_DAYS: "30d",
} as const;

export type ThroughputRange =
  (typeof ThroughputRange)[keyof typeof ThroughputRange];

registerEnumType(ThroughputRange, {
  name: "ThroughputRange",
  description: "A time range of the job throughput chart.",
  valuesConfig: {
    ONE_HOUR: { description: "The last hour, in 1-minute slots." },
    ONE_DAY: { description: "The last 24 hours, in 15-minute slots." },
    ONE_WEEK: { description: "The last 7 days, in 1-hour slots." },
    TWO_WEEKS: { description: "The last 14 days, in 2-hour slots." },
    THIRTY_DAYS: { description: "The last 30 days, in 4-hour slots." },
  },
});
