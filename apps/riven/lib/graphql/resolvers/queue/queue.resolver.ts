import { Arg, Authorized, ID, Int, Query, Resolver } from "type-graphql";

import { CoreContext } from "#graphql/decorators/core-context.ts";

import { JobState } from "./types/enums/job-state.enum.ts";
import { QueueJobDetail } from "./types/queue-job-detail.type.ts";
import { QueueJobPage } from "./types/queue-job-page.type.ts";
import { QueueSummary } from "./types/queue-summary.type.ts";
import {
  loadJob,
  loadQueue,
  loadQueueJobs,
  loadQueues,
} from "./utilities/load-queue-views.ts";

import type { Permissions } from "@repo/util-auth/access-control";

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
}
