import { HttpResponse } from "msw/http";

import { GET_QUEUE_JOB } from "#app/(protected)/queues/_data/get-queue-job.query.ts";
import { GET_QUEUE_JOBS } from "#app/(protected)/queues/_data/get-queue-jobs.query.ts";
import {
  GET_QUEUE,
  GET_QUEUES,
} from "#app/(protected)/queues/_data/get-queues.query.ts";
import {
  toGraphQLJobState,
  toJobState,
} from "#app/(protected)/queues/_data/map-queue-data.ts";
import {
  getJob,
  getJobs,
  getQueue,
  getQueues,
} from "#app/(protected)/queues/_fixtures/fixture-data.ts";
import { api } from "#mocks/graphql.ts";

import type {
  JobFlowEntryFragment,
  JobMediaItemFragment,
  QueueJobDetailFragment,
  QueueJobFragment,
  QueueJobPageFragment,
  QueueSummaryFragment,
} from "#app/(protected)/queues/_data/queue-fragments.typegen.ts";
import type {
  FlowNode,
  JobDetail,
  JobJson,
  JobMediaItem,
  JobPage,
  JobSummary,
  QueueSummary,
} from "#app/(protected)/queues/_types/job-queue.ts";

const queueKinds = {
  flow: "FLOW",
  sandboxed: "SANDBOXED",
  plugin: "PLUGIN",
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
    queue.kind === "plugin"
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
    },
    ...node.children.flatMap((child) => toFlowEntries(child, node)),
  ];
}

const toJobJsonResult = (json: JobJson) => ({
  __typename: "JobJson" as const,
  ...json,
});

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

/** Answers every queue query from the fixtures. */
export const queueHandlers = [
  createQueuesHandler(),
  createQueueHandler(),
  createQueueJobsHandler(),
  createQueueJobHandler(),
] as const;
