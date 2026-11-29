import { gql } from "@apollo/client";

import type {
  PauseQueueMutation,
  PauseQueueMutationVariables,
} from "./pause-queue.mutation.typegen.ts";
import type { TypedDocumentNode } from "@apollo/client";

export const PAUSE_QUEUE: TypedDocumentNode<
  PauseQueueMutation,
  PauseQueueMutationVariables
> = gql`
  mutation PauseQueue($queueName: ID!) {
    pauseQueue(queueName: $queueName) {
      name
      isPaused
    }
  }
`;
