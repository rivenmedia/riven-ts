import { setTimeout } from "node:timers/promises";

import { queueMetadataRegistry } from "./queue-metadata-registry.ts";
import { workerRegistry } from "./worker-registry.ts";

import type { Job, JobNode } from "bullmq";

const REMOVAL_RETRY_DELAY_MS = 250;
const REMOVAL_MAX_ATTEMPTS = 120; // ~30 seconds
const MAX_CHILDREN = 1000;

/**
 * Plugin jobs with a custom ID are reused by every item that needs the same result, such as a season
 * and an episode that download the same torrent. While one is unfinished, another item may be waiting for it.
 */
function mayBeAwaitedElsewhere({ finishedOn, opts, queueName }: Job) {
  return (
    !finishedOn &&
    opts.jobId !== undefined &&
    queueMetadataRegistry.get(queueName)?.kind === "plugin"
  );
}

/**
 * Removes a job, and every job in its flow, from the given queue.
 *
 * BullMQ throws when removing a job that is locked by a worker. To guard against this, an
 * active job is cancelled and its removal is retried until it succeeds or times out.
 *
 * Each job is removed before its children. Otherwise, a cancelled job would wake up its parent, which
 * then carries on as if the job had failed, and its own children could be removed while they are running.
 *
 * @param queueName The queue name in which the job is stored
 * @param jobId The ID of the root job to remove
 *
 * @returns A boolean indicating whether the job was successfully removed or not
 */
export async function removeJobTree(queueName: string, jobId: string) {
  const { flow } = await import("#message-queue/flows/producer.ts");
  const { logger } = await import("#utilities/logger/logger.ts");

  let lastError: unknown = null;

  for (let attempt = 0; attempt < REMOVAL_MAX_ATTEMPTS; attempt++) {
    // `getFlow` resolves with nothing when the producer is closing.
    const jobFlow = (await flow.getFlow({
      id: jobId,
      queueName,
      depth: 2, // The job and its direct children
      maxChildren: MAX_CHILDREN,
    })) as JobNode | undefined;

    // The job is already gone (e.g. it completed and was cleaned up, or was removed elsewhere).
    if (!jobFlow) {
      return false;
    }

    try {
      await jobFlow.job.remove({ removeChildren: false });
    } catch (error) {
      lastError = error;

      workerRegistry
        .get(queueName)
        ?.cancelJob(jobId, `Job ${jobId} is being removed`);

      await setTimeout(REMOVAL_RETRY_DELAY_MS);

      continue;
    }

    // Children that have already been cleaned up are undefined.
    const children = (jobFlow.children ?? []) as (JobNode | undefined)[];

    await Promise.all(
      children.map(async (child) => {
        if (child?.job.id && !mayBeAwaitedElsewhere(child.job)) {
          await removeJobTree(child.job.queueName, child.job.id);
        }
      }),
    );

    return true;
  }

  logger.warn(`Failed to remove job ${jobId} from queue ${queueName}`, {
    err: lastError,
  });

  return false;
}
