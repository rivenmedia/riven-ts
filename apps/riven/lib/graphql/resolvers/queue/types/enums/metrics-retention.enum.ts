import { registerEnumType } from "type-graphql";

import { MetricsRetention } from "#settings/sections/metrics-retention.schema.ts";

export { MetricsRetention } from "#settings/sections/metrics-retention.schema.ts";

registerEnumType(MetricsRetention.enum, {
  name: "MetricsRetention",
  description: "How long Riven keeps the job metrics of its queues.",
  valuesConfig: {
    ONE_HOUR: { description: "1 hour." },
    ONE_WEEK: { description: "1 week." },
    TWO_WEEKS: { description: "2 weeks." },
    ONE_MONTH: { description: "8 weeks, which BullMQ calls a month." },
  },
});
