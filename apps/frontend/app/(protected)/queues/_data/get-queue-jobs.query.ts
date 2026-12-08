import { gql } from "@apollo/client";

import { QUEUE_JOB_PAGE_FRAGMENT } from "./queue-fragments.ts";

import type {
  GetQueueJobsQuery,
  GetQueueJobsQueryVariables,
} from "./get-queue-jobs.query.typegen.ts";
import type { TypedDocumentNode } from "@apollo/client";

export const GET_QUEUE_JOBS: TypedDocumentNode<
  GetQueueJobsQuery,
  GetQueueJobsQueryVariables
> = gql`
  query GetQueueJobs($queueName: ID!, $state: JobState!, $page: Int!) {
    queueJobs(queueName: $queueName, state: $state, page: $page) {
      ...QueueJobPage @unmask
    }
  }

  ${QUEUE_JOB_PAGE_FRAGMENT}
`;
