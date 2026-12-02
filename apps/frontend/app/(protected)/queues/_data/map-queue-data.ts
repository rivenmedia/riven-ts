import { fromGraphQLRange } from "../_utilities/throughput-ranges.ts";

import type {
  JobState as GraphQLJobState,
  JobDelayReason,
} from "#app/_types/__generated__/graphql.ts";
import type {
  FlowNode,
  JobDetail,
  JobMediaItem,
  JobPage,
  JobSummary,
  QueueSummary,
  Throughput,
} from "../_types/job-queue.ts";
import type { JobState } from "../_utilities/job-states.ts";
import type {
  JobFlowEntryFragment,
  JobMediaItemFragment,
  QueueJobDetailFragment,
  QueueJobFragment,
  QueueJobPageFragment,
  QueueSummaryFragment,
  QueueThroughputFragment,
} from "./queue-fragments.typegen.ts";
import type { Route } from "next";

const jobStates = {
  WAITING: "waiting",
  PRIORITIZED: "prioritized",
  WAITING_CHILDREN: "waiting-children",
  ACTIVE: "active",
  DELAYED: "delayed",
  FAILED: "failed",
  COMPLETED: "completed",
  PAUSED: "paused",
} as const satisfies Record<GraphQLJobState, JobState>;

const graphQLJobStates = {
  waiting: "WAITING",
  prioritized: "PRIORITIZED",
  "waiting-children": "WAITING_CHILDREN",
  active: "ACTIVE",
  delayed: "DELAYED",
  failed: "FAILED",
  completed: "COMPLETED",
  paused: "PAUSED",
} as const satisfies Record<JobState, GraphQLJobState>;

const delayReasons = {
  RETRY_BACKOFF: "retry-backoff",
  SCHEDULED: "scheduled",
} as const satisfies Record<JobDelayReason, JobSummary["delayReason"]>;

export const toJobState = (state: GraphQLJobState) => jobStates[state];

export const toGraphQLJobState = (state: JobState) => graphQLJobStates[state];

export function toQueueSummary(queue: QueueSummaryFragment): QueueSummary {
  const { counts } = queue;
  const base = {
    name: queue.name,
    isPaused: queue.isPaused,
    counts: {
      waiting: counts.waiting,
      prioritized: counts.prioritized,
      "waiting-children": counts.waitingChildren,
      active: counts.active,
      delayed: counts.delayed,
      failed: counts.failed,
      completed: counts.completed,
      paused: counts.paused,
    },
  };

  switch (queue.kind) {
    case "FLOW": {
      return { ...base, kind: "flow" };
    }
    case "SANDBOXED": {
      return { ...base, kind: "sandboxed" };
    }
    case "PLUGIN": {
      if (!queue.plugin) {
        throw new Error(`Plugin queue ${queue.name} has no plugin`);
      }

      return {
        ...base,
        kind: "plugin",
        plugin: { id: queue.plugin.id, displayName: queue.plugin.displayName },
      };
    }
    case "FETCH": {
      if (!queue.plugin) {
        throw new Error(`Fetch queue ${queue.name} has no plugin`);
      }

      return {
        ...base,
        kind: "fetch",
        plugin: { id: queue.plugin.id, displayName: queue.plugin.displayName },
      };
    }
  }
}

/** The details page of a media item (D22). */
export function mediaItemDetailsPath(item: JobMediaItemFragment): Route {
  switch (item.__typename) {
    case "Movie": {
      return `/details/media/movie/${item.primaryExternalId}` as Route;
    }
    case "Show": {
      return `/details/media/show/${item.primaryExternalId}` as Route;
    }
    case "Season": {
      return `/details/media/show/${item.show.primaryExternalId}/seasons/${item.number.toString()}` as Route;
    }
    case "Episode": {
      return `/details/media/show/${item.show.primaryExternalId}/seasons/${item.seasonNumber.toString()}/episodes/${item.number.toString()}` as Route;
    }
  }
}

function toJobMediaItem(item: JobMediaItemFragment): JobMediaItem {
  const detailsPath = mediaItemDetailsPath(item);

  switch (item.__typename) {
    case "Movie": {
      return {
        title: item.title,
        ...(item.year === null ? {} : { subtitle: item.year.toString() }),
        detailsPath,
      };
    }
    case "Show": {
      return { title: item.title, detailsPath };
    }
    case "Season": {
      return {
        title: item.show.title,
        subtitle: `Season ${item.number.toString()}`,
        detailsPath,
      };
    }
    case "Episode": {
      return {
        title: item.show.title,
        subtitle: `Season ${item.seasonNumber.toString()}, episode ${item.number.toString()}`,
        detailsPath,
      };
    }
  }
}

/** The fields that a job and a job's details share. */
type QueueJobFields = Omit<QueueJobFragment, "__typename" | " $fragmentName">;

function toSummaryFields(job: QueueJobFields): JobSummary {
  return {
    id: job.id,
    name: job.name,
    queueName: job.queueName,
    state: toJobState(job.state),
    ...(job.mediaItem ? { mediaItem: toJobMediaItem(job.mediaItem) } : {}),
    attemptsMade: job.attemptsMade,
    maxAttempts: job.maxAttempts,
    createdAt: job.createdAt,
    ...(job.processedAt === null ? {} : { processedAt: job.processedAt }),
    ...(job.finishedAt === null ? {} : { finishedAt: job.finishedAt }),
    ...(job.runAt === null ? {} : { runAt: job.runAt }),
    ...(job.delayReason === null
      ? {}
      : { delayReason: delayReasons[job.delayReason] }),
    ...(job.progress === null ? {} : { progress: job.progress }),
    ...(job.failedReason === null ? {} : { failedReason: job.failedReason }),
    ...(job.children
      ? {
          children: {
            completed: job.children.completed,
            total: job.children.total,
          },
        }
      : {}),
    ...(job.parent
      ? { parent: { id: job.parent.id, queueName: job.parent.queueName } }
      : {}),
  };
}

export const toJobSummary = (job: QueueJobFragment) => toSummaryFields(job);

/** A mutable node, filled in while the tree is rebuilt. */
interface FlowNodeDraft extends Omit<FlowNode, "children"> {
  children: FlowNodeDraft[];
}

const toFlowNode = (entry: JobFlowEntryFragment): FlowNodeDraft => ({
  id: entry.id,
  queueName: entry.queueName,
  state: toJobState(entry.state),
  ...(entry.failureIgnoredByParent ? { failureIgnoredByParent: true } : {}),
  ...(entry.queueKnown ? {} : { queueKnown: false }),
  hiddenChildCount: entry.hiddenChildCount,
  children: [],
});

/** Identifies a job in a flow, as a job's ID is only unique within its queue. */
const flowNodeKey = (queueName: string, id: string) =>
  JSON.stringify([queueName, id]);

/**
 * Rebuilds a flow tree from its flat list, whose root is the entry without a parent.
 *
 * Each entry names its parent by queue and ID, so the list can come in any order. Children keep their order in the
 * list.
 */
export function toFlowTree(entries: readonly JobFlowEntryFragment[]): FlowNode {
  const nodes = new Map(
    entries.map((entry) => [
      flowNodeKey(entry.queueName, entry.id),
      toFlowNode(entry),
    ]),
  );
  const rootEntry = entries.find(({ parentId }) => parentId === null);
  const root =
    rootEntry && nodes.get(flowNodeKey(rootEntry.queueName, rootEntry.id));

  if (!root) {
    throw new Error("A flow needs a root job");
  }

  for (const entry of entries) {
    if (entry.parentId === null) {
      continue;
    }

    const node = nodes.get(flowNodeKey(entry.queueName, entry.id));
    const parent = nodes.get(
      flowNodeKey(entry.parentQueueName ?? "", entry.parentId),
    );

    if (!node || !parent) {
      throw new Error(
        `Flow job ${entry.queueName} #${entry.id} has no parent in the flow`,
      );
    }

    parent.children.push(node);
  }

  return root;
}

export function toJobDetail(job: QueueJobDetailFragment): JobDetail {
  const summary = toSummaryFields(job);

  return {
    ...summary,
    stacktrace: job.stacktrace,
    logs: { lines: job.logs.lines, total: job.logs.total },
    data: { text: job.data.text, truncated: job.data.truncated },
    ...(job.returnValue
      ? {
          returnValue: {
            text: job.returnValue.text,
            truncated: job.returnValue.truncated,
          },
        }
      : {}),
    // Riven sends an empty flow when the job left its flow while it loaded
    flow:
      job.flow.length > 0
        ? toFlowTree(job.flow)
        : {
            id: job.id,
            queueName: job.queueName,
            state: summary.state,
            hiddenChildCount: 0,
            children: [],
          },
  };
}

export function toJobPage(page: QueueJobPageFragment): JobPage {
  return {
    jobs: page.jobs.map(toJobSummary),
    page: page.page,
    pageCount: page.pageCount,
    total: page.total,
    pageSize: page.pageSize,
  };
}

export function toThroughput(result: QueueThroughputFragment): Throughput {
  return {
    range: fromGraphQLRange(result.range),
    availableRanges: result.availableRanges.map(fromGraphQLRange),
    retention: result.retention,
    recordingSince: result.recordingSince,
    slots: result.slots.map((slot) => ({
      start: slot.start,
      end: slot.end,
      completed: slot.completed,
      failed: slot.failed,
      recorded: slot.recorded,
    })),
  };
}
