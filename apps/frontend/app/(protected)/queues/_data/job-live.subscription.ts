import { gql } from "@apollo/client";

import { QUEUE_JOB_DETAIL_FRAGMENT } from "./queue-fragments.ts";

import type {
  JobLiveSubscription,
  JobLiveSubscriptionVariables,
} from "./job-live.subscription.typegen.ts";
import type { TypedDocumentNode } from "@apollo/client";

export const JOB_LIVE: TypedDocumentNode<
  JobLiveSubscription,
  JobLiveSubscriptionVariables
> = gql`
  subscription JobLive($queueName: ID!, $jobId: ID!) {
    jobLive(queueName: $queueName, jobId: $jobId) {
      ... on JobSnapshot {
        job {
          ...QueueJobDetail @unmask
        }
      }
      ... on QueueBackendUnavailable {
        reason
      }
    }
  }

  ${QUEUE_JOB_DETAIL_FRAGMENT}
`;
