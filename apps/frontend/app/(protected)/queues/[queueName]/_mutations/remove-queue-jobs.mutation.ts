import { gql } from "@apollo/client";

import type {
  RemoveQueueJobsMutation,
  RemoveQueueJobsMutationVariables,
} from "./remove-queue-jobs.mutation.typegen.ts";
import type { TypedDocumentNode } from "@apollo/client";

export const REMOVE_QUEUE_JOBS: TypedDocumentNode<
  RemoveQueueJobsMutation,
  RemoveQueueJobsMutationVariables
> = gql`
  mutation RemoveQueueJobs($queueName: ID!, $jobIds: [ID!]!) {
    removeQueueJobs(queueName: $queueName, jobIds: $jobIds) {
      succeeded
      failed {
        id
        reason
      }
    }
  }
`;
