import assert from "node:assert";
import { performance } from "node:perf_hooks";
import {
  Arg,
  Authorized,
  ID,
  Int,
  Resolver,
  Root,
  Subscription,
} from "type-graphql";

import { CoreKey } from "#graphql/context.ts";

import { JobState } from "./types/enums/job-state.enum.ts";
import {
  JobLiveResult,
  QueueJobsLiveResult,
  QueuesLiveResult,
} from "./types/live-results.union.ts";
import {
  loadJob,
  loadJobState,
  loadQueue,
  loadQueueJobs,
  loadQueues,
} from "./utilities/load-queue-views.ts";
import { subscribeToQueueView } from "./utilities/queue-live-pollers.ts";
import { requireQueue } from "./utilities/require-queue.ts";

import type { ApolloServerContext } from "#graphql/context.ts";
import type { JobFlowEntry } from "./types/job-flow-entry.type.ts";
import type { JobSnapshot } from "./types/job-snapshot.type.ts";
import type { QueueJobsSnapshot } from "./types/queue-jobs-snapshot.type.ts";
import type { QueuesSnapshot } from "./types/queues-snapshot.type.ts";
import type { LiveEmission } from "./utilities/live-poller.ts";
import type { Permissions } from "@repo/util-auth/access-control";
import type { SubscribeResolverData } from "type-graphql";

/** How long `jobLive` reuses a job's flow while the job's state stays the same. */
const FLOW_REFETCH_MS = 15_000;

type LiveData<TArgs> = SubscribeResolverData<
  unknown,
  TArgs,
  ApolloServerContext
>;

interface QueueJobsLiveArgs {
  queueName: string;
  state: JobState;
  page: number;
}

interface JobLiveArgs {
  queueName: string;
  jobId: string;
}

/**
 * A view's database queries. A subscription's context lives as long as the subscription,
 * so a fresh fork is used for each poll to avoid resolving stale data from its identity map.
 */
const forkOf = ({ context }: LiveData<unknown>) => context[CoreKey].em.fork();

const toLiveResult = <T>(emission: LiveEmission<T>) =>
  emission.kind === "snapshot" ? emission.value : { reason: emission.reason };

function subscribeToQueues() {
  return subscribeToQueueView(
    JSON.stringify(["queues"]),
    null,
    async (): Promise<QueuesSnapshot> => ({ queues: await loadQueues() }),
  );
}

function subscribeToQueueJobs(data: LiveData<QueueJobsLiveArgs>) {
  const { queueName, state, page } = data.args;

  requireQueue(queueName);

  return subscribeToQueueView(
    JSON.stringify(["queueJobs", queueName, state, page]),
    queueName,
    async (): Promise<QueueJobsSnapshot> => {
      const [queue, jobPage] = await Promise.all([
        loadQueue(queueName),
        loadQueueJobs(forkOf(data), queueName, state, page),
      ]);

      assert.ok(queue && jobPage, `Queue "${queueName}" disappeared`);

      return { queue, jobPage };
    },
  );
}

function subscribeToJob(data: LiveData<JobLiveArgs>) {
  const { queueName, jobId } = data.args;
  const queue = requireQueue(queueName);

  // Reading a flow walks the whole tree, so it is read again only when the job's state
  // changes or the flow is old.
  let cachedFlow:
    | { state: JobState; fetchedAt: number; flow: JobFlowEntry[] }
    | undefined = undefined;

  return subscribeToQueueView(
    JSON.stringify(["job", queueName, jobId]),
    queueName,
    async (): Promise<JobSnapshot> => {
      const state = await loadJobState(queue, jobId);
      const now = performance.now();
      const currentFlow =
        cachedFlow &&
        cachedFlow.state === state &&
        now - cachedFlow.fetchedAt < FLOW_REFETCH_MS
          ? cachedFlow.flow
          : undefined;

      const job = await loadJob(
        forkOf(data),
        queueName,
        jobId,
        currentFlow ? { flow: currentFlow } : {},
      );

      if (job && state && !currentFlow) {
        cachedFlow = { state, fetchedAt: now, flow: job.flow };
      }

      return { job };
    },
  );
}

@Authorized<Permissions>({ queue: ["read"] })
@Resolver()
export class QueueLiveResolver {
  @Subscription(() => QueuesLiveResult, {
    description:
      "Emits the queues overview straight away, and again whenever it changes.",
    subscribe: subscribeToQueues,
  })
  public queuesLive(@Root() emission: LiveEmission<QueuesSnapshot>) {
    return toLiveResult(emission);
  }

  @Subscription(() => QueueJobsLiveResult, {
    description:
      "Emits a page of a queue's jobs in the given state straight away, and again whenever it changes. A page outside the range returns the nearest page.",
    subscribe: subscribeToQueueJobs,
  })
  public queueJobsLive(
    @Arg("queueName", () => ID) _queueName: string,
    @Arg("state", () => JobState) _state: JobState,
    @Arg("page", () => Int, { defaultValue: 1 }) _page: number,
    @Root() emission: LiveEmission<QueueJobsSnapshot>,
  ) {
    return toLiveResult(emission);
  }

  @Subscription(() => JobLiveResult, {
    description:
      "Emits a job with its details and flow straight away, and again whenever it changes. The job is `null` once it has been removed.",
    subscribe: subscribeToJob,
  })
  public jobLive(
    @Arg("queueName", () => ID) _queueName: string,
    @Arg("jobId", () => ID) _jobId: string,
    @Root() emission: LiveEmission<JobSnapshot>,
  ) {
    return toLiveResult(emission);
  }
}
