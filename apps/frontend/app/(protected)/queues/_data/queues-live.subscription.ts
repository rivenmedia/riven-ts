import { gql } from "@apollo/client";

import { QUEUE_SUMMARY_FRAGMENT } from "./queue-fragments.ts";

import type {
  QueuesLiveSubscription,
  QueuesLiveSubscriptionVariables,
} from "./queues-live.subscription.typegen.ts";
import type { TypedDocumentNode } from "@apollo/client";

export const QUEUES_LIVE: TypedDocumentNode<
  QueuesLiveSubscription,
  QueuesLiveSubscriptionVariables
> = gql`
  subscription QueuesLive {
    queuesLive {
      ... on QueuesSnapshot {
        queues {
          ...QueueSummary @unmask
        }
      }
      ... on QueueBackendUnavailable {
        reason
      }
    }
  }

  ${QUEUE_SUMMARY_FRAGMENT}
`;
