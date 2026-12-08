import { HttpResponse } from "msw/http";

import { GET_QUEUE_JOB } from "#app/(protected)/queues/_data/get-queue-job.query.ts";
import { GET_QUEUE_JOBS } from "#app/(protected)/queues/_data/get-queue-jobs.query.ts";
import { GET_QUEUE_THROUGHPUT } from "#app/(protected)/queues/_data/get-queue-throughput.query.ts";
import {
  GET_QUEUE,
  GET_QUEUES,
} from "#app/(protected)/queues/_data/get-queues.query.ts";
import { JOB_LIVE } from "#app/(protected)/queues/_data/job-live.subscription.ts";
import {
  toGraphQLJobState,
  toJobState,
} from "#app/(protected)/queues/_data/map-queue-data.ts";
import { QUEUE_JOBS_LIVE } from "#app/(protected)/queues/_data/queue-jobs-live.subscription.ts";
import { QUEUES_LIVE } from "#app/(protected)/queues/_data/queues-live.subscription.ts";
import {
  getJob,
  getJobs,
  getQueue,
  getQueues,
} from "#app/(protected)/queues/_fixtures/fixture-data.ts";
import { sampleThroughput } from "#app/(protected)/queues/_fixtures/throughput.fixture.ts";
import {
  fromGraphQLRange,
  toGraphQLRange,
} from "#app/(protected)/queues/_utilities/throughput-ranges.ts";
import { api } from "#mocks/graphql.ts";

import type { GetQueueThroughputQueryVariables } from "#app/(protected)/queues/_data/get-queue-throughput.query.typegen.ts";
import type { JobLiveSubscription } from "#app/(protected)/queues/_data/job-live.subscription.typegen.ts";
import type {
  JobFlowEntryFragment,
  JobMediaItemFragment,
  QueueJobDetailFragment,
  QueueJobFragment,
  QueueJobPageFragment,
  QueueSummaryFragment,
  QueueThroughputFragment,
} from "#app/(protected)/queues/_data/queue-fragments.typegen.ts";
import type { QueueJobsLiveSubscription } from "#app/(protected)/queues/_data/queue-jobs-live.subscription.typegen.ts";
import type { QueuesLiveSubscription } from "#app/(protected)/queues/_data/queues-live.subscription.typegen.ts";
import type {
  FlowNode,
  JobDetail,
  JobMediaItem,
  JobPage,
  JobSummary,
  QueueSummary,
  Throughput,
} from "#app/(protected)/queues/_types/job-queue.ts";
import type { JobJson } from "#app/_types/__generated__/graphql.ts";
import type { TypedDocumentNode } from "@apollo/client";
import type { GraphQLVariables } from "msw/graphql";

const queueKinds = {
  flow: "FLOW",
  sandboxed: "SANDBOXED",
  plugin: "PLUGIN",
  fetch: "FETCH",
} as const satisfies Record<QueueSummary["kind"], QueueSummaryFragment["kind"]>;

const delayReasons = {
  "retry-backoff": "RETRY_BACKOFF",
  scheduled: "SCHEDULED",
} as const satisfies Record<
  NonNullable<JobSummary["delayReason"]>,
  NonNullable<QueueJobFragment["delayReason"]>
>;

/** Riven's answer for a fixture queue. */
export const toQueueSummaryResult = (
  queue: QueueSummary,
): QueueSummaryFragment => ({
  __typename: "QueueSummary",
  name: queue.name,
  kind: queueKinds[queue.kind],
  isPaused: queue.isPaused,
  plugin:
    queue.kind === "plugin" || queue.kind === "fetch"
      ? { __typename: "QueuePlugin", ...queue.plugin }
      : null,
  counts: {
    __typename: "JobCounts",
    waiting: queue.counts.waiting,
    prioritized: queue.counts.prioritized,
    waitingChildren: queue.counts["waiting-children"],
    active: queue.counts.active,
    delayed: queue.counts.delayed,
    failed: queue.counts.failed,
    completed: queue.counts.completed,
    paused: queue.counts.paused,
  },
});

const show = (title: string, primaryExternalId: string) =>
  ({
    __typename: "Show",
    id: primaryExternalId,
    title,
    primaryExternalId,
  }) as const;

/**
 * Riven's media item for a fixture's, read back from its details path
 * (`/details/media/<type>/<id>`) and its subtitle (`Season <n>, episode <n>`).
 */
function toMediaItemResult({
  title,
  subtitle = "",
  detailsPath,
}: JobMediaItem): JobMediaItemFragment {
  const [type, primaryExternalId = ""] = detailsPath.split("/").slice(3);

  if (type === "movie") {
    return {
      __typename: "Movie",
      id: primaryExternalId,
      title,
      year: subtitle ? Number(subtitle) : null,
      primaryExternalId,
    };
  }

  const [seasonNumber, episodeNumber] = subtitle.startsWith("Season ")
    ? (subtitle.match(/\d+/gu) ?? []).map(Number)
    : [];

  if (seasonNumber !== undefined && episodeNumber !== undefined) {
    return {
      __typename: "Episode",
      id: `${primaryExternalId}-${seasonNumber.toString()}-${episodeNumber.toString()}`,
      number: episodeNumber,
      seasonNumber,
      show: show(title, primaryExternalId),
    };
  }

  if (seasonNumber !== undefined) {
    return {
      __typename: "Season",
      id: `${primaryExternalId}-${seasonNumber.toString()}`,
      number: seasonNumber,
      show: show(title, primaryExternalId),
    };
  }

  return show(title, primaryExternalId);
}

const toQueueJobFields = (job: JobSummary) => ({
  id: job.id,
  name: job.name,
  queueName: job.queueName,
  state: toGraphQLJobState(job.state),
  attemptsMade: job.attemptsMade,
  maxAttempts: job.maxAttempts,
  createdAt: job.createdAt,
  processedAt: job.processedAt ?? null,
  finishedAt: job.finishedAt ?? null,
  runAt: job.runAt ?? null,
  delayReason: job.delayReason ? delayReasons[job.delayReason] : null,
  progress: job.progress ?? null,
  failedReason: job.failedReason ?? null,
  children: job.children
    ? { __typename: "JobChildren" as const, ...job.children }
    : null,
  parent: job.parent
    ? { __typename: "JobParent" as const, ...job.parent }
    : null,
  mediaItem: job.mediaItem ? toMediaItemResult(job.mediaItem) : null,
});

/** Riven's answer for a fixture job. */
export const toQueueJobResult = (job: JobSummary): QueueJobFragment => ({
  __typename: "QueueJob",
  ...toQueueJobFields(job),
});

/** Riven's answer for a page of fixture jobs. */
export const toQueueJobPageResult = (page: JobPage): QueueJobPageFragment => ({
  __typename: "QueueJobPage",
  page: page.page,
  pageCount: page.pageCount,
  pageSize: page.pageSize,
  total: page.total,
  jobs: page.jobs.map(toQueueJobResult),
});

/** Flattens a flow depth first, each node before its children, as Riven does. */
function toFlowEntries(
  node: FlowNode,
  parent?: FlowNode,
): JobFlowEntryFragment[] {
  return [
    {
      __typename: "JobFlowEntry",
      id: node.id,
      queueName: node.queueName,
      state: toGraphQLJobState(node.state),
      parentId: parent?.id ?? null,
      parentQueueName: parent?.queueName ?? null,
      failureIgnoredByParent: node.failureIgnoredByParent ?? false,
      hiddenChildCount: node.hiddenChildCount,
      queueKnown: node.queueKnown ?? true,
    },
    ...node.children.flatMap((child) => toFlowEntries(child, node)),
  ];
}

const toJobJsonResult = (json: JobJson) =>
  ({
    __typename: "JobJson",
    ...json,
  }) satisfies JobJson;

/** Riven's answer for a fixture job's details. */
export const toQueueJobDetailResult = (
  job: JobDetail,
): QueueJobDetailFragment => ({
  __typename: "QueueJobDetail",
  ...toQueueJobFields(job),
  stacktrace: [...job.stacktrace],
  logs: {
    __typename: "JobLogs",
    lines: [...job.logs.lines],
    total: job.logs.total,
  },
  data: toJobJsonResult(job.data),
  returnValue: job.returnValue ? toJobJsonResult(job.returnValue) : null,
  flow: toFlowEntries(job.flow),
});

export const createQueuesHandler = (queues = getQueues()) =>
  api.query(GET_QUEUES, () =>
    HttpResponse.json({ data: { queues: queues.map(toQueueSummaryResult) } }),
  );

export const createQueueHandler = () =>
  api.query(GET_QUEUE, ({ variables }) => {
    const queue = getQueue(variables.name);

    return HttpResponse.json({
      data: { queue: queue ? toQueueSummaryResult(queue) : null },
    });
  });

export const createQueueJobsHandler = () =>
  api.query(GET_QUEUE_JOBS, ({ variables }) => {
    const { queueName, state, page } = variables;

    return HttpResponse.json({
      data: {
        queueJobs: getQueue(queueName)
          ? toQueueJobPageResult(getJobs(queueName, toJobState(state), page))
          : null,
      },
    });
  });

export const createQueueJobHandler = () =>
  api.query(GET_QUEUE_JOB, ({ variables }) => {
    const job = getJob(variables.queueName, variables.jobId);

    return HttpResponse.json({
      data: { queueJob: job ? toQueueJobDetailResult(job) : null },
    });
  });

/** Riven's answer for a fixture throughput. */
export const toQueueThroughputResult = (
  throughput: Throughput,
): QueueThroughputFragment => ({
  __typename: "QueueThroughput",
  range: toGraphQLRange(throughput.range),
  availableRanges: throughput.availableRanges.map((range) =>
    toGraphQLRange(range),
  ),
  retention: throughput.retention,
  recordingSince: throughput.recordingSince,
  slots: throughput.slots.map((slot) => ({
    __typename: "ThroughputSlot",
    ...slot,
  })),
});

/** Riven's sample throughput for the requested range. Without one, Riven picks the longest that the retention covers. */
const sampleThroughputFor = ({ range }: GetQueueThroughputQueryVariables) =>
  sampleThroughput({
    range: range ? fromGraphQLRange(range) : "30d",
  });

/**
 * Mocks `queueThroughput`, which answers with the sample throughput for the requested range.
 *
 * @param result The throughput for the query's variables, or `"unavailable"` to answer as Riven does when it can't
 * reach Redis
 */
export const createQueueThroughputHandler = (
  result: (
    variables: GetQueueThroughputQueryVariables,
  ) => Throughput | "unavailable" = sampleThroughputFor,
) =>
  api.query(GET_QUEUE_THROUGHPUT, ({ variables }) => {
    const throughput = result(variables);

    if (throughput === "unavailable") {
      return HttpResponse.json({
        data: null,
        errors: [
          {
            message: "Queue data is unavailable",
            extensions: { code: "QUEUE_BACKEND_UNAVAILABLE" },
          },
        ],
      });
    }

    return HttpResponse.json({
      data: { queueThroughput: toQueueThroughputResult(throughput) },
    });
  });

/** What a live subscription sends while Redis can't be read. */
export const queueBackendUnavailableResult = {
  __typename: "QueueBackendUnavailable",
  reason: "Connection is closed.",
} as const;

/** Riven's `queuesLive` snapshot of fixture queues. */
export const toQueuesLiveResult = (
  queues: readonly QueueSummary[],
): QueuesLiveSubscription => ({
  queuesLive: {
    __typename: "QueuesSnapshot",
    queues: queues.map(toQueueSummaryResult),
  },
});

/** Riven's `queueJobsLive` snapshot of a fixture queue and page of its jobs. */
export const toQueueJobsLiveResult = (
  queue: QueueSummary,
  jobPage: JobPage,
): QueueJobsLiveSubscription => ({
  queueJobsLive: {
    __typename: "QueueJobsSnapshot",
    queue: toQueueSummaryResult(queue),
    jobPage: toQueueJobPageResult(jobPage),
  },
});

/** Riven's `jobLive` snapshot of a fixture job, or of a deleted job. */
export const toJobLiveResult = (
  job: JobDetail | null,
): JobLiveSubscription => ({
  jobLive: {
    __typename: "JobSnapshot",
    job: job ? toQueueJobDetailResult(job) : null,
  },
});

interface LiveFeedOptions {
  /**
   * Sends nothing, not even when a client subscribes, as if the socket couldn't reach Riven. Pair it with a
   * disconnected `useLiveConnection`.
   */
  silent?: boolean;
}

/**
 * Mocks one of Riven's live subscriptions, which sends the whole view as soon as a client subscribes and again
 * whenever it changes.
 *
 * Until `publish` is called, each subscription gets the fixtures' view for its variables. A `null` view errors the
 * subscription, as Riven does for an unknown queue.
 *
 * @returns The handler, a function that changes the view and sends it to every subscriber, and how many subscribers
 * are listening
 */
function createLiveFeed<
  Query extends Record<string, unknown>,
  Variables extends GraphQLVariables,
>(
  document: TypedDocumentNode<Query, Variables>,
  fromFixtures: (variables: Variables) => Query | null,
  { silent = false }: LiveFeedOptions,
) {
  let current: Query | undefined = undefined;

  const subscribers = new Set<(data: Query) => void>();

  return {
    handler: api.subscription(document, ({ subscription, finalize }) => {
      const view = current ?? fromFixtures(subscription.variables);

      if (!view) {
        subscription.error([{ message: "Queue not found" }]);

        return;
      }

      const send = (data: Query) => {
        if (!silent) {
          subscription.publish({ data });
        }
      };

      subscribers.add(send);

      finalize(() => {
        subscribers.delete(send);
      });

      send(view);
    }),
    publish: (data: Query) => {
      current = data;

      for (const send of subscribers) {
        send(data);
      }
    },
    get subscriberCount() {
      return subscribers.size;
    },
  };
}

export const createQueuesLiveFeed = (options: LiveFeedOptions = {}) =>
  createLiveFeed(QUEUES_LIVE, () => toQueuesLiveResult(getQueues()), options);

export const createQueueJobsLiveFeed = (options: LiveFeedOptions = {}) =>
  createLiveFeed(
    QUEUE_JOBS_LIVE,
    ({ queueName, state, page }) => {
      const queue = getQueue(queueName);

      return queue
        ? toQueueJobsLiveResult(
            queue,
            getJobs(queueName, toJobState(state), page),
          )
        : null;
    },
    options,
  );

export const createJobLiveFeed = (options: LiveFeedOptions = {}) =>
  createLiveFeed(
    JOB_LIVE,
    ({ queueName, jobId }) => toJobLiveResult(getJob(queueName, jobId) ?? null),
    options,
  );

export type QueuesLiveFeed = ReturnType<typeof createQueuesLiveFeed>;

export type QueueJobsLiveFeed = ReturnType<typeof createQueueJobsLiveFeed>;

export type JobLiveFeed = ReturnType<typeof createJobLiveFeed>;

/** Answers every queue query from the fixtures. */
export const queueHandlers = [
  createQueuesHandler(),
  createQueueHandler(),
  createQueueJobsHandler(),
  createQueueJobHandler(),
  createQueueThroughputHandler(),
] as const;

/**
 * Answers every live queue subscription from the fixtures.
 *
 * Only for the browser: in Node, a subscription handler would also match the WebSocket that `proxy.ts` forwards to
 * Riven, and take it over.
 */
export const queueLiveHandlers = [
  createQueuesLiveFeed().handler,
  createQueueJobsLiveFeed().handler,
  createJobLiveFeed().handler,
] as const;
