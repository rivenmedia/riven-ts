import { MetricsTime } from "bullmq";
import { expect, it } from "vitest";

import { GeneralSettings } from "./general-settings.schema.ts";
import {
  METRICS_RETENTION_LABELS,
  METRICS_RETENTION_MINUTES,
} from "./metrics-retention.schema.ts";

it("defaults metrics retention to two weeks", () => {
  const settings = GeneralSettings.parse({
    scraping: {},
    scheduling: {},
    logging: {},
    queues: {},
  });

  expect(settings.queues.metricsRetention).toBe("TWO_WEEKS");
});

it("maps each retention onto MetricsTime", () => {
  expect(METRICS_RETENTION_MINUTES).toStrictEqual({
    ONE_HOUR: MetricsTime.ONE_HOUR,
    ONE_WEEK: MetricsTime.ONE_WEEK,
    TWO_WEEKS: MetricsTime.TWO_WEEKS,
    ONE_MONTH: MetricsTime.ONE_MONTH,
  });
});

it("asks before lowering metrics retention", () => {
  const meta = GeneralSettings.shape.queues.shape.metricsRetention.meta();

  expect(meta?.optionLabels).toStrictEqual(METRICS_RETENTION_LABELS);
  expect(meta?.confirmOnChange).toStrictEqual({
    when: "decrease",
    title: "Delete older job metrics?",
    description:
      "Lowering job metrics retention from {from} to {to} deletes metrics older than {to} once Riven restarts and the next job finishes. The throughput charts lose that history. You can't undo this.",
    confirmLabel: "Lower retention",
  });
});
