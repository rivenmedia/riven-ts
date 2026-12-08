import { gql } from "@apollo/client";

export const QUEUE_SUMMARY_FRAGMENT = gql`
  fragment QueueSummary on QueueSummary {
    name
    kind
    isPaused
    plugin {
      id
      displayName
    }
    counts {
      waiting
      prioritized
      waitingChildren
      active
      delayed
      failed
      completed
      paused
    }
  }
`;

export const JOB_MEDIA_ITEM_FRAGMENT = gql`
  fragment JobMediaItem on MediaItemUnion {
    ... on Movie {
      id
      title
      year
      primaryExternalId
    }
    ... on Show {
      id
      title
      primaryExternalId
    }
    ... on Season {
      id
      number
      show {
        id
        title
        primaryExternalId
      }
    }
    ... on Episode {
      id
      number
      seasonNumber
      show {
        id
        title
        primaryExternalId
      }
    }
  }
`;

export const QUEUE_JOB_FRAGMENT = gql`
  fragment QueueJob on QueueJob {
    id
    name
    queueName
    state
    attemptsMade
    maxAttempts
    createdAt
    processedAt
    finishedAt
    runAt
    delayReason
    progress
    failedReason
    children {
      completed
      total
    }
    parent {
      id
      queueName
    }
    mediaItem {
      ...JobMediaItem @unmask
    }
  }

  ${JOB_MEDIA_ITEM_FRAGMENT}
`;

export const JOB_FLOW_ENTRY_FRAGMENT = gql`
  fragment JobFlowEntry on JobFlowEntry {
    id
    queueName
    state
    parentId
    parentQueueName
    failureIgnoredByParent
    hiddenChildCount
    queueKnown
  }
`;

export const QUEUE_JOB_DETAIL_FRAGMENT = gql`
  fragment QueueJobDetail on QueueJobDetail {
    id
    name
    queueName
    state
    attemptsMade
    maxAttempts
    createdAt
    processedAt
    finishedAt
    runAt
    delayReason
    progress
    failedReason
    children {
      completed
      total
    }
    parent {
      id
      queueName
    }
    mediaItem {
      ...JobMediaItem @unmask
    }
    stacktrace
    logs {
      lines
      total
    }
    data {
      text
      truncated
    }
    returnValue {
      text
      truncated
    }
    flow {
      ...JobFlowEntry @unmask
    }
  }

  ${JOB_MEDIA_ITEM_FRAGMENT}
  ${JOB_FLOW_ENTRY_FRAGMENT}
`;

export const QUEUE_JOB_PAGE_FRAGMENT = gql`
  fragment QueueJobPage on QueueJobPage {
    page
    pageCount
    pageSize
    total
    jobs {
      ...QueueJob @unmask
    }
  }

  ${QUEUE_JOB_FRAGMENT}
`;

export const QUEUE_THROUGHPUT_FRAGMENT = gql`
  fragment QueueThroughput on QueueThroughput {
    range
    availableRanges
    retention
    recordingSince
    slots {
      start
      end
      completed
      failed
      recorded
    }
  }
`;
