import { gql } from "@apollo/client";

import {
  QUEUE_JOB_PAGE_FRAGMENT,
  QUEUE_SUMMARY_FRAGMENT,
} from "./queue-fragments.ts";

import type {
  QueueJobsLiveSubscription,
  QueueJobsLiveSubscriptionVariables,
} from "./queue-jobs-live.subscription.typegen.ts";
import type { TypedDocumentNode } from "@apollo/client";

export const QUEUE_JOBS_LIVE: TypedDocumentNode<
  QueueJobsLiveSubscription,
  QueueJobsLiveSubscriptionVariables
> = gql`
  subscription QueueJobsLive($queueName: ID!, $state: JobState!, $page: Int!) {
    queueJobsLive(queueName: $queueName, state: $state, page: $page) {
      ... on QueueJobsSnapshot {
        queue {
          ...QueueSummary @unmask
        }
        jobPage {
          ...QueueJobPage @unmask
        }
      }
      ... on QueueBackendUnavailable {
        reason
      }
    }
  }

  ${QUEUE_SUMMARY_FRAGMENT}
  ${QUEUE_JOB_PAGE_FRAGMENT}
`;
