import { parentOf } from "./map-job.ts";

import type { JobBatchFailure } from "../types/job-batch-failure.type.ts";
import type { JobBatchResult } from "../types/job-batch-result.type.ts";
import type { Job, Queue } from "bullmq";

/** The reason given for a job that is running, which some actions refuse. */
export const JOB_IS_RUNNING = "Job is running";

const reasonOf = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

/**
 * Runs an action on one job, or returns why the job was refused or the action failed.
 *
 * A job that is part of a flow is refused before anything else, as acting on it alone
 * would leave its flow inconsistent.
 */
async function runJobAction(
  queue: Queue,
  id: string,
  action: (job: Job) => Promise<void>,
  { refuseActive }: { refuseActive: boolean },
): Promise<JobBatchFailure | undefined> {
  const job = await queue.getJob(id);

  if (!job) {
    return { id, reason: "Job not found" };
  }

  if (parentOf(job)) {
    return { id, reason: "Part of a flow" };
  }

  if (refuseActive && (await job.isActive())) {
    return { id, reason: JOB_IS_RUNNING };
  }

  try {
    await action(job);

    return undefined;
  } catch (error) {
    return { id, reason: reasonOf(error) };
  }
}

/**
 * Runs an action on each of a queue's jobs, and reports which ones succeeded.
 *
 * @param options.refuseActive Whether to refuse a job that is running.
 */
export async function runJobBatch(
  queue: Queue,
  jobIds: readonly string[],
  action: (job: Job) => Promise<void>,
  options: { refuseActive: boolean },
): Promise<JobBatchResult> {
  const ids = [...new Set(jobIds)];
  const failures = await Promise.all(
    ids.map(async (id) => runJobAction(queue, id, action, options)),
  );

  return {
    succeeded: ids.filter((_id, index) => !failures[index]),
    failed: failures.filter((failure) => failure !== undefined),
  };
}
