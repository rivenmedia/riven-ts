import { gql } from "@apollo/client";

import type {
  ResumeQueueMutation,
  ResumeQueueMutationVariables,
} from "./resume-queue.mutation.typegen.ts";
import type { TypedDocumentNode } from "@apollo/client";

export const RESUME_QUEUE: TypedDocumentNode<
  ResumeQueueMutation,
  ResumeQueueMutationVariables
> = gql`
  mutation ResumeQueue($queueName: ID!) {
    resumeQueue(queueName: $queueName) {
      name
      isPaused
    }
  }
`;
