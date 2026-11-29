import { UnrecoverableError } from "bullmq";
import { expect, vi } from "vitest";

import { it as baseIt } from "#__tests__/test-context.ts";
import { ProcessMediaItemFlow } from "#message-queue/flows/process-media-item/process-media-item.schema.ts";
import { ParseScrapeResultsSandboxedJob } from "#message-queue/sandboxed-jobs/jobs/parse-scrape-results/parse-scrape-results.schema.ts";
import { logger } from "#utilities/logger/logger.ts";

const it = baseIt.extend(
  "createParseScrapeResultsWorker",
  async ({}, { onCleanup }) => {
    const { createSandboxedWorker } =
      await import("#message-queue/sandboxed-jobs/utilities/create-sandboxed-worker.ts");

    return () => {
      const { queue, worker } = createSandboxedWorker(
        ParseScrapeResultsSandboxedJob,
        new URL(
          import.meta.resolve("@repo/riven/workers/parse-scrape-results"),
        ),
      );

      onCleanup(async () => {
        await worker.close();
        await queue.close();
      });

      return { queue, worker };
    };
  },
);

it("records completed and failed jobs", async ({ createFlowWorker }) => {
  // The worker logs each failed job, which is expected here.
  vi.spyOn(logger, "error").mockReturnValue(logger);

  const completed = Promise.withResolvers<undefined>();
  const failed = Promise.withResolvers<undefined>();

  const { queue, worker } = createFlowWorker(
    ProcessMediaItemFlow,
    async ({ job }: { job: { name: string } }) => {
      if (job.name === "fails") {
        throw new UnrecoverableError("Expected failure");
      }

      return Promise.resolve(undefined);
    },
  );

  worker.on("completed", () => {
    completed.resolve(undefined);
  });

  worker.on("failed", () => {
    failed.resolve(undefined);
  });

  await queue.add("completes", {});
  await queue.add("fails", {});

  await Promise.all([completed.promise, failed.promise]);

  const completedMetrics = await queue.getMetrics("completed");
  const failedMetrics = await queue.getMetrics("failed");

  expect(completedMetrics.meta.count).toBe(1);
  expect(failedMetrics.meta.count).toBe(1);
});

it("keeps as many minutes as the retention setting", ({
  createFlowWorker,
  overrideRuntimeSettings,
}) => {
  overrideRuntimeSettings({
    general: { queues: { metricsRetention: "ONE_HOUR" } },
  });

  const { worker } = createFlowWorker(ProcessMediaItemFlow, vi.fn());

  expect(worker.opts.metrics).toStrictEqual({ maxDataPoints: 60 });
});

it("records metrics in sandboxed workers", ({
  createParseScrapeResultsWorker,
}) => {
  const { worker } = createParseScrapeResultsWorker();

  expect(worker.opts.metrics).toStrictEqual({ maxDataPoints: 20_160 });
});

it("records metrics in plugin workers", ({ createPluginWorker }) => {
  const { worker } = createPluginWorker(
    "riven.media-item.scrape.requested",
    "test",
    vi.fn(),
  );

  expect(worker.opts.metrics).toStrictEqual({ maxDataPoints: 20_160 });
});
