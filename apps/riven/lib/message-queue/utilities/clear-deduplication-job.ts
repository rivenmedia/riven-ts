import { setTimeout } from "node:timers/promises";

import { queueRegistry } from "./queue-registry.ts";
import { workerRegistry } from "./worker-registry.ts";

import type { JobNode } from "bullmq";

const REMOVAL_RETRY_DELAY_MS = 250;
const REMOVAL_MAX_ATTEMPTS = 120; // ~30 seconds

/**
 * Asks the local workers to abort any jobs in the tree that are currently being processed.
 *
 * BullMQ refuses to remove a job (or a parent with a descendant) that is locked by a worker,
 * so active jobs have to be released before removal can succeed.
 */
function cancelActiveJobs(node: JobNode | undefined, reason: string) {
  if (!node) {
    return;
  }

  const { job, children } = node;

  if (job.id) {
    workerRegistry.get(job.queueName)?.cancelJob(job.id, reason);
  }

  for (const child of children ?? []) {
    cancelActiveJobs(child, reason);
  }
}

/**
 * Removes a job from the given queue by its deduplication identifier.
 *
 * This is useful when reprocessing jobs, for example after a media item has been re-indexed.
 *
 * BullMQ throws when removing a job that is locked by a worker. To guard against this, any
 * active jobs in the flow are cancelled and the removal is retried until it succeeds or times out.
 *
 * @param queueName The queue name in which the job is stored
 * @param deduplicationId The deduplication identifier given to the job that is to be removed
 *
 * @returns A boolean indicating whether the job was successfully removed or not
 */
export async function clearDeduplicationJob(
  queueName: string,
  deduplicationId: string,
) {
  const { flow } = await import("#message-queue/flows/producer.ts");
  const { logger } = await import("#utilities/logger/logger.ts");

  const queue = queueRegistry.get(queueName);

  if (!queue) {
    throw new Error(`Unable to find ${queueName} queue in registry`);
  }

  const deduplicationJobId = await queue.getDeduplicationJobId(deduplicationId);

  if (!deduplicationJobId) {
    return false;
  }

  let lastError: unknown = null;

  for (let attempt = 0; attempt < REMOVAL_MAX_ATTEMPTS; attempt++) {
    // `getFlow` resolves with nothing when the producer is closing.
    const deduplicationFlow = (await flow.getFlow({
      id: deduplicationJobId,
      queueName,
    })) as JobNode | undefined;

    // The job is already gone (e.g. it completed and was cleaned up, or was removed elsewhere).
    if (!deduplicationFlow) {
      return false;
    }

    try {
      await deduplicationFlow.job.remove();

      return true;
    } catch (error) {
      lastError = error;

      cancelActiveJobs(
        deduplicationFlow,
        `Job ${deduplicationJobId} is being removed`,
      );

      await setTimeout(REMOVAL_RETRY_DELAY_MS);
    }
  }

  logger.warn(
    `Failed to remove job with deduplication ID ${deduplicationId} from queue ${queueName}`,
    { err: lastError },
  );

  return false;
}
