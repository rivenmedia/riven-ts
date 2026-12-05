import { gql } from "@apollo/client";

import { QUEUE_JOB_DETAIL_FRAGMENT } from "./queue-fragments.ts";

import type {
  GetQueueJobQuery,
  GetQueueJobQueryVariables,
} from "./get-queue-job.query.typegen.ts";
import type { TypedDocumentNode } from "@apollo/client";

export const GET_QUEUE_JOB: TypedDocumentNode<
  GetQueueJobQuery,
  GetQueueJobQueryVariables
> = gql`
  query GetQueueJob($queueName: ID!, $jobId: ID!) {
    queueJob(queueName: $queueName, jobId: $jobId) {
      ...QueueJobDetail @unmask
    }
  }

  ${QUEUE_JOB_DETAIL_FRAGMENT}
`;
