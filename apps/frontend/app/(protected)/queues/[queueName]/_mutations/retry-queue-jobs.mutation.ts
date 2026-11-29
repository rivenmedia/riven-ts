import { gql } from "@apollo/client";

import type {
  RetryQueueJobsMutation,
  RetryQueueJobsMutationVariables,
} from "./retry-queue-jobs.mutation.typegen.ts";
import type { TypedDocumentNode } from "@apollo/client";

export const RETRY_QUEUE_JOBS: TypedDocumentNode<
  RetryQueueJobsMutation,
  RetryQueueJobsMutationVariables
> = gql`
  mutation RetryQueueJobs($queueName: ID!, $jobIds: [ID!]!) {
    retryQueueJobs(queueName: $queueName, jobIds: $jobIds) {
      succeeded
      failed {
        id
        reason
      }
    }
  }
`;
