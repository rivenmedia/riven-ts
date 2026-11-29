import { gql } from "@apollo/client";

import type {
  CleanQueueMutation,
  CleanQueueMutationVariables,
} from "./clean-queue.mutation.typegen.ts";
import type { TypedDocumentNode } from "@apollo/client";

export const CLEAN_QUEUE: TypedDocumentNode<
  CleanQueueMutation,
  CleanQueueMutationVariables
> = gql`
  mutation CleanQueue($queueName: ID!, $state: CleanableJobState!) {
    cleanQueue(queueName: $queueName, state: $state)
  }
`;
