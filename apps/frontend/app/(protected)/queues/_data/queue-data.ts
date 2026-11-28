import { query } from "#lib/graphql/client.ts";

import { GET_QUEUE_JOB } from "./get-queue-job.query.ts";
import { GET_QUEUE_JOBS } from "./get-queue-jobs.query.ts";
import { GET_QUEUE, GET_QUEUES } from "./get-queues.query.ts";
import {
  toGraphQLJobState,
  toJobDetail,
  toJobPage,
  toQueueSummary,
} from "./map-queue-data.ts";

import type { JobPage } from "../_types/job-queue.ts";
import type { JobState } from "../_utilities/job-states.ts";

/**
 * The GraphQL adapter, for server components. It maps Riven's queue queries
 * onto the view-model types in `_types/job-queue.ts`.
 */
export const JOB_PAGE_SIZE = 25;

export async function getQueues() {
  const { data } = await query({ query: GET_QUEUES });

  return (data?.queues ?? []).map(toQueueSummary);
}

export async function getQueue(queueName: string) {
  const { data } = await query({
    query: GET_QUEUE,
    variables: { name: queueName },
  });

  return data?.queue ? toQueueSummary(data.queue) : undefined;
}

export async function getJobs(
  queueName: string,
  state: JobState,
  page: number,
): Promise<JobPage> {
  const { data } = await query({
    query: GET_QUEUE_JOBS,
    variables: { queueName, state: toGraphQLJobState(state), page },
  });

  if (!data?.queueJobs) {
    return {
      jobs: [],
      page: 1,
      pageCount: 1,
      total: 0,
      pageSize: JOB_PAGE_SIZE,
    };
  }

  return toJobPage(data.queueJobs);
}

export async function getJob(queueName: string, jobId: string) {
  const { data } = await query({
    query: GET_QUEUE_JOB,
    variables: { queueName, jobId },
  });

  return data?.queueJob ? toJobDetail(data.queueJob) : undefined;
}
