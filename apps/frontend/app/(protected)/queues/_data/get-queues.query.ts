import { gql } from "@apollo/client";

import { QUEUE_SUMMARY_FRAGMENT } from "./queue-fragments.ts";

import type {
  GetQueueQuery,
  GetQueueQueryVariables,
  GetQueuesQuery,
  GetQueuesQueryVariables,
} from "./get-queues.query.typegen.ts";
import type { TypedDocumentNode } from "@apollo/client";

export const GET_QUEUES: TypedDocumentNode<
  GetQueuesQuery,
  GetQueuesQueryVariables
> = gql`
  query GetQueues {
    queues {
      ...QueueSummary @unmask
    }
  }

  ${QUEUE_SUMMARY_FRAGMENT}
`;

export const GET_QUEUE: TypedDocumentNode<
  GetQueueQuery,
  GetQueueQueryVariables
> = gql`
  query GetQueue($name: ID!) {
    queue(name: $name) {
      ...QueueSummary @unmask
    }
  }

  ${QUEUE_SUMMARY_FRAGMENT}
`;
