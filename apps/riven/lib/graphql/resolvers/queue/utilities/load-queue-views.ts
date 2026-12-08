import { MediaItem } from "@repo/util-plugin-sdk/dto/entities";

import { Job } from "bullmq";

import { queueMetadataRegistry } from "#message-queue/utilities/queue-metadata-registry.ts";
import { queueRegistry } from "#message-queue/utilities/queue-registry.ts";

import { JobState } from "../types/enums/job-state.enum.ts";
import { mapJob, parentOf, toJobJson } from "./map-job.ts";

import type { QueueMetadata } from "#message-queue/utilities/queue-metadata-registry.ts";
import type { JobFlowEntry } from "../types/job-flow-entry.type.ts";
import type { QueueJobDetail } from "../types/queue-job-detail.type.ts";
import type { QueueJobPage } from "../types/queue-job-page.type.ts";
import type { QueueJob } from "../types/queue-job.type.ts";
import type { QueueSummary } from "../types/queue-summary.type.ts";
import type { EntityManager } from "@mikro-orm/core";
import type { Queue } from "bullmq";

const PAGE_SIZE = 25;
const MAX_CHILDREN = 50;
const LOG_LINES = 500;

/** BullMQ scores a delayed job as `runAt * 0x1000` plus a counter below 0x1000. */
const DELAYED_SCORE_MULTIPLIER = 0x10_00;

/** The states whose next job to run (or soonest to run) comes first. */
const ASCENDING_STATES: ReadonlySet<JobState> = new Set<JobState>([
  "waiting",
  "prioritized",
  "paused",
  "delayed",
]);

const JOB_STATES: ReadonlySet<string> = new Set(Object.values(JobState));

const isJobState = (state: string): state is JobState => JOB_STATES.has(state);

type MappedJob = ReturnType<typeof mapJob>;

/**
 * The BullMQ list type of a state. BullMQ reads the paused list as well whenever the
 * types include `waiting`, but `wait` is the wait list alone.
 */
const jobTypeOf = (state: JobState) => (state === "waiting" ? "wait" : state);

/**
 * Tells a job in the paused list from a waiting one, as BullMQ reports both as `waiting`.
 */
async function tabStateOf(
  queue: Queue | undefined,
  jobId: string,
  state: string,
): Promise<JobState | undefined> {
  // Every Riven queue is registered; a job of any other queue keeps BullMQ's state.
  if (state === "waiting" && queue) {
    const client = await queue.client;
    const position = await client.lpos(queue.toKey("paused"), jobId);

    return position === null ? "waiting" : "paused";
  }

  return isJobState(state) ? state : undefined;
}

/**
 * The state of a job as the tabs list it, or `undefined` for a state they don't show.
 *
 * `getState()` reports a job in the paused list as `waiting`, but the Paused tab lists it.
 */
async function stateOf(job: Job) {
  return tabStateOf(
    queueRegistry.get(job.queueName),
    String(job.id),
    await job.getState(),
  );
}

/**
 * The state of a job by its ID, as the tabs list it, or `undefined` for a removed job or
 * a state the tabs don't show.
 */
export async function loadJobState(queue: Queue, jobId: string) {
  return tabStateOf(queue, jobId, await queue.getJobState(jobId));
}

/** The order of children in a flow, so that a capped list never hides a failure. */
const CHILD_STATE_ORDER: Partial<Record<JobState, number>> = {
  failed: 0,
  active: 1,
  completed: 3,
};

const childOrderOf = (state: JobState) => CHILD_STATE_ORDER[state] ?? 2;

/** The queues the overview lists, which are those with metadata. */
export const listQueues = () =>
  [...queueMetadataRegistry].flatMap(([name, metadata]) => {
    const queue = queueRegistry.get(name);

    return queue ? [{ queue, metadata }] : [];
  });

/** A queue that has metadata, or `undefined` for an unknown queue. */
export const findQueue = (name: string) =>
  queueMetadataRegistry.has(name) ? queueRegistry.get(name) : undefined;

async function summariseQueue(
  queue: Queue,
  metadata: QueueMetadata,
): Promise<QueueSummary> {
  const [isPaused, counts] = await Promise.all([
    queue.isPaused(),
    queue.getJobCounts(...Object.values(JobState)),
  ]);

  return {
    name: queue.name,
    kind: metadata.kind,
    isPaused,
    counts: {
      waiting: counts["waiting"] ?? 0,
      prioritized: counts["prioritized"] ?? 0,
      waitingChildren: counts["waiting-children"] ?? 0,
      active: counts["active"] ?? 0,
      delayed: counts["delayed"] ?? 0,
      failed: counts["failed"] ?? 0,
      completed: counts["completed"] ?? 0,
      paused: counts["paused"] ?? 0,
    },
    plugin:
      metadata.kind === "plugin" || metadata.kind === "fetch"
        ? { id: metadata.pluginId }
        : undefined,
  };
}

/**
 * Lists every queue that has metadata, with its job counts.
 */
export async function loadQueues() {
  return Promise.all(
    listQueues().map(async ({ queue, metadata }) =>
      summariseQueue(queue, metadata),
    ),
  );
}

/**
 * Returns a queue that has metadata, with its job counts, or `null` for an unknown queue.
 */
export async function loadQueue(name: string) {
  const queue = findQueue(name);
  const metadata = queueMetadataRegistry.get(name);

  return queue && metadata ? summariseQueue(queue, metadata) : null;
}

/**
 * Reads when each delayed job runs from its score in the queue's delayed set, with one
 * round trip. A job that has left the delayed set is left out.
 */
async function loadDelayedUntil(queue: Queue, jobs: readonly Job[]) {
  const ids = jobs.map(({ id }) => String(id));

  if (ids.length === 0) {
    return new Map<string, number>();
  }

  const client = await queue.client;
  const delayedKey = queue.toKey("delayed");
  const pipeline = client.pipeline();

  for (const id of ids) {
    pipeline.zscore(delayedKey, id);
  }

  const results = (await pipeline.exec()) ?? [];

  return new Map<string, number>(
    ids.flatMap((id, index) => {
      const [error, score] = results[index] ?? [];

      return error || typeof score !== "string"
        ? []
        : [[id, Math.floor(Number(score) / DELAYED_SCORE_MULTIPLIER)] as const];
    }),
  );
}

async function loadDelayedUntilOf(
  queue: Queue,
  jobs: readonly Job[],
  state: JobState,
) {
  return state === "delayed"
    ? loadDelayedUntil(queue, jobs)
    : new Map<string, number>();
}

/** Loads the media items of the given jobs' contexts with one query. */
async function loadMediaItems(em: EntityManager, jobs: readonly MappedJob[]) {
  const ids = [
    ...new Set(jobs.flatMap(({ mediaItemId }) => mediaItemId ?? [])),
  ];

  if (ids.length === 0) {
    return new Map<string, MediaItem>();
  }

  const items = await em.find(MediaItem, { id: { $in: ids } });

  return new Map<string, MediaItem>(items.map((item) => [item.id, item]));
}

async function loadChildren(job: Job) {
  const {
    processed = 0,
    unprocessed = 0,
    ignored = 0,
    failed = 0,
  } = await job.getDependenciesCount();

  return {
    completed: processed,
    total: processed + unprocessed + ignored + failed,
  };
}

async function loadChildrenOfWaitingJob(job: Job, state: JobState) {
  return state === "waiting-children" ? loadChildren(job) : undefined;
}

function toQueueJob(
  { mediaItemId, failureIgnoredByParent: _, ...job }: MappedJob,
  mediaItems: ReadonlyMap<string, MediaItem>,
  children: QueueJob["children"],
) {
  return {
    ...job,
    mediaItem: (mediaItemId && mediaItems.get(mediaItemId)) ?? null,
    children,
  };
}

/**
 * Returns one page of a queue's jobs in the given state, or `null` for an unknown queue.
 *
 * A page outside the range is clamped to the first or last page.
 */
export async function loadQueueJobs(
  em: EntityManager,
  queueName: string,
  state: JobState,
  page: number,
): Promise<QueueJobPage | null> {
  const queue = findQueue(queueName);

  if (!queue) {
    return null;
  }

  const jobType = jobTypeOf(state);
  const total = await queue.getJobCountByTypes(jobType);
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const currentPage = Math.min(Math.max(page, 1), pageCount);
  const start = (currentPage - 1) * PAGE_SIZE;

  // BullMQ returns `undefined` for a job removed between reading the IDs and the jobs,
  // e.g. by `removeOnComplete` trimming old jobs.
  const listedJobs: readonly (Job | undefined)[] = await queue.getJobs(
    [jobType],
    start,
    start + PAGE_SIZE - 1,
    ASCENDING_STATES.has(state),
  );
  const jobs = listedJobs.filter((job) => job !== undefined);

  const delayedUntil = await loadDelayedUntilOf(queue, jobs, state);
  const mappedJobs = jobs.map((job) =>
    mapJob(job, state, { delayedUntil: delayedUntil.get(String(job.id)) }),
  );

  const [mediaItems, children] = await Promise.all([
    loadMediaItems(em, mappedJobs),
    Promise.all(jobs.map(async (job) => loadChildrenOfWaitingJob(job, state))),
  ]);

  return {
    jobs: mappedJobs.map((job, index) =>
      toQueueJob(job, mediaItems, children[index]),
    ),
    page: currentPage,
    pageCount,
    total,
    pageSize: PAGE_SIZE,
  };
}

/** Follows a job's parents up to the root of its flow, through the registered queues. */
async function findFlowRoot(job: Job) {
  let root = job;
  let parent = parentOf(root);

  while (parent) {
    const parentQueue = queueRegistry.get(parent.queueName);
    const parentJob = parentQueue && (await Job.fromId(parentQueue, parent.id));

    if (!parentJob) {
      break;
    }

    root = parentJob;
    parent = parentOf(root);
  }

  return root;
}

/**
 * A flow tree node. BullMQ leaves a node out (`undefined`) when its job was removed
 * while the tree was being read.
 */
interface FlowNode {
  job: Job;
  children?: readonly (FlowNode | undefined)[];
}

interface FlowNodeWithState {
  node: FlowNode;
  state: JobState;
}

/** Reads the state of each node, leaving out removed nodes and states the tabs don't show. */
async function withStates(nodes: readonly (FlowNode | undefined)[]) {
  const results = await Promise.all(
    nodes.map(async (node) => {
      const state = node && (await stateOf(node.job));

      return node && state ? [{ node, state }] : [];
    }),
  );

  return results.flat();
}

/**
 * Flattens a flow tree, keeping at most 50 children of each node.
 *
 * Failed and active children come first, and completed children last.
 */
async function flattenFlow(
  { node: { job, children = [] }, state }: FlowNodeWithState,
  parent?: { id: string; queueName: string },
): Promise<JobFlowEntry[]> {
  const [childrenWithStates, childCounts] = await Promise.all([
    withStates(children),
    children.length > 0 ? loadChildren(job) : { total: 0 },
  ]);

  const shownChildren = childrenWithStates
    .toSorted((a, b) => childOrderOf(a.state) - childOrderOf(b.state))
    .slice(0, MAX_CHILDREN);

  const id = String(job.id);

  const descendants = await Promise.all(
    shownChildren.map(async (child) =>
      flattenFlow(child, { id, queueName: job.queueName }),
    ),
  );

  return [
    {
      id,
      queueName: job.queueName,
      state,
      parentId: parent?.id,
      parentQueueName: parent?.queueName,
      failureIgnoredByParent: mapJob(job, state).failureIgnoredByParent,
      hiddenChildCount: Math.max(0, childCounts.total - shownChildren.length),
      queueKnown: findQueue(job.queueName) !== undefined,
    },
    ...descendants.flat(),
  ];
}

/**
 * Loads the flow tree a job belongs to, from its root and at full depth.
 */
async function loadFlow(job: Job) {
  // Imported lazily, as the flow producer reads the settings when it is imported,
  // and the schema generation script runs without them.
  const { flow } = await import("#message-queue/flows/producer.ts");
  const root = await findFlowRoot(job);

  const tree: FlowNode | undefined = await flow.getFlow({
    id: String(root.id),
    queueName: root.queueName,
    depth: Number.POSITIVE_INFINITY,
    maxChildren: MAX_CHILDREN,
  });

  const [rootWithState] = await withStates([tree]);

  return rootWithState ? flattenFlow(rootWithState) : [];
}

/**
 * Returns a job with its details and flow, or `null` for an unknown queue or job.
 *
 * @param options.flow A flow loaded earlier, used instead of loading it again.
 */
export async function loadJob(
  em: EntityManager,
  queueName: string,
  jobId: string,
  options: { flow?: JobFlowEntry[] } = {},
): Promise<QueueJobDetail | null> {
  const queue = findQueue(queueName);
  const job = await queue?.getJob(jobId);

  if (!queue || !job) {
    return null;
  }

  const state = await stateOf(job);

  if (!state) {
    return null;
  }

  const delayedUntil = await loadDelayedUntilOf(queue, [job], state);
  const mappedJob = mapJob(job, state, {
    delayedUntil: delayedUntil.get(String(job.id)),
  });

  const [mediaItems, children, logs, jobFlow] = await Promise.all([
    loadMediaItems(em, [mappedJob]),
    loadChildrenOfWaitingJob(job, state),
    queue.getJobLogs(jobId, -LOG_LINES, -1),
    options.flow ?? loadFlow(job),
  ]);

  const returnValue: unknown = job.returnvalue;

  return {
    ...toQueueJob(mappedJob, mediaItems, children),
    stacktrace: job.stacktrace ?? [],
    logs: { lines: logs.logs, total: logs.count },
    data: toJobJson(job.data),
    returnValue:
      returnValue === null || returnValue === undefined
        ? undefined
        : toJobJson(returnValue),
    flow: jobFlow,
  };
}
