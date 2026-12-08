import { setTimeout } from "node:timers/promises";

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
 * Removes a job, and every job in its flow, from the given queue.
 *
 * BullMQ throws when removing a job that is locked by a worker. To guard against this, any
 * active jobs in the flow are cancelled and the removal is retried until it succeeds or times out.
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
    })) as JobNode | undefined;

    // The job is already gone (e.g. it completed and was cleaned up, or was removed elsewhere).
    if (!jobFlow) {
      return false;
    }

    try {
      await jobFlow.job.remove();

      return true;
    } catch (error) {
      lastError = error;

      cancelActiveJobs(jobFlow, `Job ${jobId} is being removed`);

      await setTimeout(REMOVAL_RETRY_DELAY_MS);
    }
  }

  logger.warn(`Failed to remove job ${jobId} from queue ${queueName}`, {
    err: lastError,
  });

  return false;
}
