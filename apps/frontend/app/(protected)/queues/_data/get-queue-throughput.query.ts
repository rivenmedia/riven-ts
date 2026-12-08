import { gql } from "@apollo/client";

import { QUEUE_THROUGHPUT_FRAGMENT } from "./queue-fragments.ts";

import type {
  GetQueueThroughputQuery,
  GetQueueThroughputQueryVariables,
} from "./get-queue-throughput.query.typegen.ts";
import type { TypedDocumentNode } from "@apollo/client";

export const GET_QUEUE_THROUGHPUT: TypedDocumentNode<
  GetQueueThroughputQuery,
  GetQueueThroughputQueryVariables
> = gql`
  query GetQueueThroughput($queueName: ID, $range: ThroughputRange) {
    queueThroughput(queueName: $queueName, range: $range) {
      ...QueueThroughput @unmask
    }
  }

  ${QUEUE_THROUGHPUT_FRAGMENT}
`;
