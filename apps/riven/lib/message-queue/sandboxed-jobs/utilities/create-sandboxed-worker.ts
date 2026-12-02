import { Worker } from "bullmq";
import { toMerged } from "es-toolkit";
import assert from "node:assert";
import { existsSync } from "node:fs";

import { createQueue } from "#message-queue/utilities/create-queue.ts";
import { metricsOptions } from "#message-queue/utilities/metrics-options.ts";
import { queueMetadataRegistry } from "#message-queue/utilities/queue-metadata-registry.ts";
import { workerRegistry } from "#message-queue/utilities/worker-registry.ts";
import { logger } from "#utilities/logger/logger.ts";
import { settings } from "#utilities/settings.ts";
import { telemetry } from "#utilities/telemetry.ts";

import type { SandboxedJobDefinition } from "#message-queue/sandboxed-jobs/index.ts";
import type { QueueOptions, WorkerOptions } from "bullmq";
import type { URL } from "node:url";
import type { ZodLiteral, ZodObject, ZodType } from "zod";

Worker.setMaxListeners(200);

export function createSandboxedWorker(
  sandboxedJobSchema: ZodObject<{
    name: ZodLiteral<SandboxedJobDefinition["name"]>;
    input: ZodType;
    output: ZodType;
  }>,
  processorURL: URL,
  queueOptions: Omit<QueueOptions, "connection" | "telemetry"> = {},
  workerOptions: Omit<
    WorkerOptions,
    | "connection"
    | "telemetry"
    | "useWorkerThreads"
    | "workerThreadsOptions"
    | "workerForkOptions"
  > = {},
) {
  const [sandboxedJobName] = sandboxedJobSchema.shape.name.def.values;

  assert.ok(
    sandboxedJobName,
    `No queue name found for flow: ${sandboxedJobSchema.shape.name.value}`,
  );

  assert.ok(
    // oxlint-disable-next-line node/no-sync
    existsSync(processorURL),
    `Processor file not found at path: ${processorURL.toString()}`,
  );

  const queue = createQueue(sandboxedJobName, queueOptions);

  queueMetadataRegistry.set(sandboxedJobName, { kind: "sandboxed" });

  const worker = new Worker(
    sandboxedJobName,
    processorURL,
    toMerged<WorkerOptions, typeof workerOptions>(
      {
        removeOnComplete: { count: 5000 },
        removeOnFail: { count: 5000 },
        metrics: metricsOptions(),
        useWorkerThreads: true,
        workerThreadsOptions: {
          execArgv: ["--enable-source-maps"],
          name: `${sandboxedJobName}-worker`,
        },
        connection: {
          url: settings.redisUrl,
        },
        telemetry,
      },
      workerOptions,
    ),
  );

  workerRegistry.set(worker.name, worker);

  worker.on("error", (error) => {
    logger.error(`${sandboxedJobName} worker error`, { err: error });
  });

  worker.on("failed", (_job, error) => {
    if (error.name === "AbortError") {
      return;
    }

    logger.error(`${sandboxedJobName} failed:`, { err: error });
  });

  return { worker, queue };
}
