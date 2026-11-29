import { RequirePermissions } from "@repo/util-plugin-sdk";

import { GraphQLError } from "graphql";
import assert from "node:assert";
import {
  Arg,
  Authorized,
  ID,
  Int,
  Mutation,
  Query,
  Resolver,
} from "type-graphql";

import { CoreContext } from "#graphql/decorators/core-context.ts";
import { removeJobTree } from "#message-queue/utilities/remove-job-tree.ts";

import { CleanableJobState } from "./types/enums/cleanable-job-state.enum.ts";
import { JobState } from "./types/enums/job-state.enum.ts";
import { ThroughputRange } from "./types/enums/throughput-range.enum.ts";
import { JobBatchResult } from "./types/job-batch-result.type.ts";
import { QueueJobDetail } from "./types/queue-job-detail.type.ts";
import { QueueJobPage } from "./types/queue-job-page.type.ts";
import { QueueSummary } from "./types/queue-summary.type.ts";
import { QueueThroughput } from "./types/queue-throughput.type.ts";
import {
  listQueues,
  loadJob,
  loadQueue,
  loadQueueJobs,
  loadQueues,
} from "./utilities/load-queue-views.ts";
import { notifyQueueChanged } from "./utilities/queue-live-pollers.ts";
import { requireQueue } from "./utilities/require-queue.ts";
import { JOB_IS_RUNNING, runJobBatch } from "./utilities/run-job-batch.ts";
import { loadThroughput } from "./utilities/throughput/load-throughput.ts";

import type { Permissions } from "@repo/util-auth/access-control";

/** The summary of a queue after an action on it, which tells the live pages first. */
async function summariseChangedQueue(name: string) {
  notifyQueueChanged(name);

  const summary = await loadQueue(name);

  assert.ok(summary, `Queue "${name}" disappeared`);

  return summary;
}

@Authorized<Permissions>({ queue: ["read"] })
@Resolver()
export class QueueResolver {
  @Query(() => [QueueSummary], {
    description: "Lists the queues that Riven runs, with their job counts.",
  })
  public async queues() {
    return loadQueues();
  }

  @Query(() => QueueSummary, {
    nullable: true,
    description: "Fetches a queue by its name, or `null` for an unknown queue.",
  })
  public async queue(@Arg("name", () => ID) name: string) {
    return loadQueue(name);
  }

  @Query(() => QueueJobPage, {
    nullable: true,
    description:
      "Fetches a page of a queue's jobs in the given state, or `null` for an unknown queue. A page outside the range returns the nearest page.",
  })
  public async queueJobs(
    @CoreContext() { em }: CoreContext,
    @Arg("queueName", () => ID) queueName: string,
    @Arg("state", () => JobState) state: JobState,
    @Arg("page", () => Int, { defaultValue: 1 }) page: number,
  ) {
    return loadQueueJobs(em, queueName, state, page);
  }

  @Query(() => QueueJobDetail, {
    nullable: true,
    description:
      "Fetches a job with its details and flow, or `null` for an unknown queue or job.",
  })
  public async queueJob(
    @CoreContext() { em }: CoreContext,
    @Arg("queueName", () => ID) queueName: string,
    @Arg("jobId", () => ID) jobId: string,
  ) {
    return loadJob(em, queueName, jobId);
  }

  @Query(() => QueueThroughput, {
    description:
      "Counts the jobs that completed and failed over a time range. Without a queue name, sums every queue that `queues` lists.",
  })
  public async queueThroughput(
    @Arg("queueName", () => ID, {
      nullable: true,
      description: "The queue to count, or `null` for every listed queue.",
    })
    queueName: string | null | undefined,
    @Arg("range", () => ThroughputRange, {
      nullable: true,
      description:
        "The time range to count. Without one, or with one the retention doesn't cover, the longest range it covers is used.",
    })
    range: ThroughputRange | null | undefined,
  ) {
    const queues =
      queueName === null || queueName === undefined
        ? listQueues().map(({ queue }) => queue)
        : [requireQueue(queueName)];

    try {
      return await loadThroughput(queues, range ?? null);
    } catch (error) {
      // Imported here rather than with this module, as the schema generation script
      // runs without the settings.
      const { logger } = await import("#utilities/logger/logger.ts");

      logger.error("The queue throughput can't be read", { err: error });

      throw new GraphQLError("Queue data is unavailable", {
        extensions: { code: "QUEUE_BACKEND_UNAVAILABLE" },
      });
    }
  }

  @RequirePermissions({ queue: ["manage"] })
  @Mutation(() => JobBatchResult, {
    description:
      "Retries failed jobs of a queue. A job that is part of a flow is refused.",
  })
  public async retryQueueJobs(
    @Arg("queueName", () => ID) queueName: string,
    @Arg("jobIds", () => [ID]) jobIds: string[],
  ) {
    const queue = requireQueue(queueName);
    const result = await runJobBatch(
      queue,
      jobIds,
      async (job) => job.retry("failed"),
      { refuseActive: false },
    );

    notifyQueueChanged(queueName);

    return result;
  }

  @RequirePermissions({ queue: ["manage"] })
  @Mutation(() => JobBatchResult, {
    description:
      "Removes jobs of a queue with their child jobs, stopping any that are running. A job that is part of a flow, or is running, is refused.",
  })
  public async removeQueueJobs(
    @Arg("queueName", () => ID) queueName: string,
    @Arg("jobIds", () => [ID]) jobIds: string[],
  ) {
    const queue = requireQueue(queueName);
    const result = await runJobBatch(
      queue,
      jobIds,
      async (job) => {
        if (!(await removeJobTree(queueName, String(job.id)))) {
          throw new Error(JOB_IS_RUNNING);
        }
      },
      { refuseActive: true },
    );

    notifyQueueChanged(queueName);

    return result;
  }

  @RequirePermissions({ queue: ["manage"] })
  @Mutation(() => QueueSummary, {
    description: "Pauses a queue, so that its workers take no new jobs.",
  })
  public async pauseQueue(@Arg("queueName", () => ID) queueName: string) {
    await requireQueue(queueName).pause();

    return summariseChangedQueue(queueName);
  }

  @RequirePermissions({ queue: ["manage"] })
  @Mutation(() => QueueSummary, {
    description: "Resumes a paused queue.",
  })
  public async resumeQueue(@Arg("queueName", () => ID) queueName: string) {
    await requireQueue(queueName).resume();

    return summariseChangedQueue(queueName);
  }

  @RequirePermissions({ queue: ["manage"] })
  @Mutation(() => Int, {
    description:
      "Removes every job of a queue in the given state, and returns how many were removed.",
  })
  public async cleanQueue(
    @Arg("queueName", () => ID) queueName: string,
    @Arg("state", () => CleanableJobState) state: CleanableJobState,
  ) {
    const removed = await requireQueue(queueName).clean(0, 0, state);

    notifyQueueChanged(queueName);

    return removed.length;
  }
}
