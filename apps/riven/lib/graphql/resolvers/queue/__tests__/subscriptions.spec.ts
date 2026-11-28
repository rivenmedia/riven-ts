import { gql } from "@apollo/client";
import assert from "node:assert";
import { createRequire } from "node:module";
import { expect, vi } from "vitest";

import { it as baseIt } from "#__tests__/test-context.ts";
import { ProcessMediaItemFlow } from "#message-queue/flows/process-media-item/process-media-item.schema.ts";
import { removeJobTree } from "#message-queue/utilities/remove-job-tree.ts";
import { logger } from "#utilities/logger/logger.ts";

import { notifyQueueChanged } from "../utilities/queue-live-pollers.ts";

import type { Principal } from "#graphql/auth/principal.ts";
import type {
  QueueSubscriptionsSpecJobLiveSubscription,
  QueueSubscriptionsSpecJobLiveSubscriptionVariables,
  QueueSubscriptionsSpecQueueJobsLiveSubscription,
  QueueSubscriptionsSpecQueueJobsLiveSubscriptionVariables,
  QueueSubscriptionsSpecQueuesLiveSubscription,
  QueueSubscriptionsSpecQueuesLiveSubscriptionVariables,
} from "./subscriptions.spec.typegen.ts";
import type { DocumentNode, TypedDocumentNode } from "@apollo/client";
import type * as GraphQL from "graphql";
import type { ExecutionResult } from "graphql";

const QUEUES_LIVE: TypedDocumentNode<
  QueueSubscriptionsSpecQueuesLiveSubscription,
  QueueSubscriptionsSpecQueuesLiveSubscriptionVariables
> = gql`
  subscription QueueSubscriptionsSpecQueuesLive {
    queuesLive {
      __typename
      ... on QueuesSnapshot {
        queues {
          name
          counts {
            waiting
          }
        }
      }
      ... on QueueBackendUnavailable {
        reason
      }
    }
  }
`;

const QUEUE_JOBS_LIVE: TypedDocumentNode<
  QueueSubscriptionsSpecQueueJobsLiveSubscription,
  QueueSubscriptionsSpecQueueJobsLiveSubscriptionVariables
> = gql`
  subscription QueueSubscriptionsSpecQueueJobsLive(
    $queueName: ID!
    $state: JobState!
    $page: Int
  ) {
    queueJobsLive(queueName: $queueName, state: $state, page: $page) {
      __typename
      ... on QueueJobsSnapshot {
        queue {
          name
          kind
        }
        jobPage {
          total
          jobs {
            id
            mediaItem {
              ... on Movie {
                id
                title
              }
            }
          }
        }
      }
      ... on QueueBackendUnavailable {
        reason
      }
    }
  }
`;

const JOB_LIVE: TypedDocumentNode<
  QueueSubscriptionsSpecJobLiveSubscription,
  QueueSubscriptionsSpecJobLiveSubscriptionVariables
> = gql`
  subscription QueueSubscriptionsSpecJobLive($queueName: ID!, $jobId: ID!) {
    jobLive(queueName: $queueName, jobId: $jobId) {
      __typename
      ... on JobSnapshot {
        job {
          id
          state
          flow {
            id
            state
            parentQueueName
          }
        }
      }
      ... on QueueBackendUnavailable {
        reason
      }
    }
  }
`;

const PLUGIN_QUEUE = "riven.media-item.scrape.requested.plugin[test]";

const MANAGER: Principal = { kind: "user", userId: "user-id", role: "manager" };

/** A subscription that started, or the errors that refused it. */
type LiveSubscription<TResult> =
  | { errors: { path: string; code: unknown }[] }
  | {
      nextEvent: () => Promise<ExecutionResult<TResult>>;
      leave: () => Promise<void>;
    };

const it = baseIt
  .extend("idleFlowQueue", async ({ createFlowWorker }) => {
    const { queue, worker } = createFlowWorker(ProcessMediaItemFlow, vi.fn());

    // Close the worker so that added jobs stay in the state they are added in.
    await worker.close();

    return queue;
  })
  .extend("subscribeAs", ({ gqlSchema, createGqlContext }, { onCleanup }) => {
    const iterators = new Set<AsyncIterator<unknown>>();

    // Leaving the subscriptions stops their pollers before the queues close.
    onCleanup(async () => {
      for (const iterator of iterators) {
        await iterator.return?.();
      }
    });

    return async <TResult, TVariables extends Record<string, unknown>>(
      principal: Principal,
      document: TypedDocumentNode<TResult, TVariables>,
      variables: TVariables,
    ): Promise<LiveSubscription<TResult>> => {
      // Vite resolves `graphql` to its ESM build, whereas type-graphql (loaded by Node)
      // uses the CJS build, so the schema must be executed by the same CJS module.
      const { subscribe } = createRequire(import.meta.url)(
        "graphql",
      ) as typeof GraphQL;

      const result = await subscribe({
        schema: gqlSchema,
        document,
        variableValues: variables,
        contextValue: createGqlContext(principal),
      });

      if (!(Symbol.asyncIterator in result)) {
        return {
          errors: (result.errors ?? []).map(({ path = [], extensions }) => ({
            path: path.join("."),
            code: extensions["code"],
          })),
        };
      }

      iterators.add(result);

      return {
        nextEvent: async () => {
          const { done, value } = await result.next();

          assert.ok(!done, "Subscription ended without emitting an event");

          // Results are built from null-prototype objects,
          // which are cloned into plain objects for strict equality checks.
          return structuredClone(value) as ExecutionResult<TResult>;
        },
        leave: async () => {
          iterators.delete(result);

          await result.return();
        },
      };
    };
  })
  .extend(
    "subscribe",
    ({ subscribeAs }) =>
      async <TResult, TVariables extends Record<string, unknown>>(
        document: TypedDocumentNode<TResult, TVariables>,
        variables: TVariables,
      ) => {
        const subscription = await subscribeAs(
          { kind: "service" },
          document,
          variables,
        );

        expect.assert("nextEvent" in subscription);

        return subscription;
      },
  );

it("emits a job, then null once it is removed", async ({
  idleFlowQueue,
  subscribe,
}) => {
  const job = await idleFlowQueue.add("job", {});

  expect.assert(job.id);

  const { nextEvent } = await subscribe(JOB_LIVE, {
    queueName: idleFlowQueue.name,
    jobId: job.id,
  });

  await expect(nextEvent()).resolves.toStrictEqual({
    data: {
      jobLive: {
        __typename: "JobSnapshot",
        job: {
          id: job.id,
          state: "WAITING",
          flow: [{ id: job.id, state: "WAITING", parentQueueName: null }],
        },
      },
    },
  });

  await expect(removeJobTree(idleFlowQueue.name, job.id)).resolves.toBe(true);

  notifyQueueChanged(idleFlowQueue.name);

  await expect(nextEvent()).resolves.toStrictEqual({
    data: { jobLive: { __typename: "JobSnapshot", job: null } },
  });
});

it("emits a job and its flow again when its queue is paused and resumed", async ({
  idleFlowQueue,
  subscribe,
}) => {
  const job = await idleFlowQueue.add("job", {});

  expect.assert(job.id);

  const { nextEvent } = await subscribe(JOB_LIVE, {
    queueName: idleFlowQueue.name,
    jobId: job.id,
  });

  await nextEvent();

  await idleFlowQueue.pause();

  notifyQueueChanged(idleFlowQueue.name);

  await expect(nextEvent()).resolves.toStrictEqual({
    data: {
      jobLive: {
        __typename: "JobSnapshot",
        job: {
          id: job.id,
          state: "PAUSED",
          flow: [{ id: job.id, state: "PAUSED", parentQueueName: null }],
        },
      },
    },
  });

  await idleFlowQueue.resume();

  notifyQueueChanged(idleFlowQueue.name);

  await expect(nextEvent()).resolves.toStrictEqual({
    data: {
      jobLive: {
        __typename: "JobSnapshot",
        job: {
          id: job.id,
          state: "WAITING",
          flow: [{ id: job.id, state: "WAITING", parentQueueName: null }],
        },
      },
    },
  });
});

it("reports an outage once, and logs it once", async ({
  idleFlowQueue,
  subscribe,
}) => {
  const warn = vi.spyOn(logger, "warn");
  const { nextEvent } = await subscribe(QUEUES_LIVE, {});

  await nextEvent();

  // Closing the queue's connection makes every read of it fail.
  await idleFlowQueue.close();

  notifyQueueChanged(idleFlowQueue.name);

  await expect(nextEvent()).resolves.toStrictEqual({
    data: {
      queuesLive: {
        __typename: "QueueBackendUnavailable",
        reason: expect.any(String),
      },
    },
  });

  notifyQueueChanged(idleFlowQueue.name);

  await vi.waitFor(() => {
    expect(warn).toHaveBeenCalledOnce();
  });

  expect(warn).toHaveBeenCalledWith(
    expect.stringContaining("queues"),
    expect.objectContaining({ err: expect.any(Error) }),
  );
});

it("emits the jobs of a plugin queue", async ({
  createPluginWorker,
  subscribe,
}) => {
  createPluginWorker("riven.media-item.scrape.requested", "test", vi.fn());

  const { nextEvent } = await subscribe(QUEUE_JOBS_LIVE, {
    queueName: PLUGIN_QUEUE,
    state: "WAITING",
  });

  await expect(nextEvent()).resolves.toStrictEqual({
    data: {
      queueJobsLive: {
        __typename: "QueueJobsSnapshot",
        queue: { name: PLUGIN_QUEUE, kind: "PLUGIN" },
        jobPage: { total: 0, jobs: [] },
      },
    },
  });
});

it("emits the jobs of a queue with their media items", async ({
  factories: { movieFactory },
  idleFlowQueue,
  subscribe,
}) => {
  const movie = await movieFactory.createOne({ title: "A Movie" });

  const { id } = await idleFlowQueue.add(
    "job",
    {},
    { rivenContext: { mediaItemId: movie.id } },
  );

  const { nextEvent } = await subscribe(QUEUE_JOBS_LIVE, {
    queueName: idleFlowQueue.name,
    state: "WAITING",
  });

  await expect(nextEvent()).resolves.toStrictEqual({
    data: {
      queueJobsLive: {
        __typename: "QueueJobsSnapshot",
        queue: { name: idleFlowQueue.name, kind: "FLOW" },
        jobPage: {
          total: 1,
          jobs: [{ id, mediaItem: { id: movie.id, title: "A Movie" } }],
        },
      },
    },
  });
});

it("emits the queues, and again when one changes", async ({
  idleFlowQueue,
  subscribe,
}) => {
  const { nextEvent } = await subscribe(QUEUES_LIVE, {});

  await expect(nextEvent()).resolves.toStrictEqual({
    data: {
      queuesLive: {
        __typename: "QueuesSnapshot",
        queues: [{ name: idleFlowQueue.name, counts: { waiting: 0 } }],
      },
    },
  });

  await idleFlowQueue.add("job", {});

  notifyQueueChanged(idleFlowQueue.name);

  await expect(nextEvent()).resolves.toStrictEqual({
    data: {
      queuesLive: {
        __typename: "QueuesSnapshot",
        queues: [{ name: idleFlowQueue.name, counts: { waiting: 1 } }],
      },
    },
  });
});

it("gives a second subscriber to the same view the current snapshot", async ({
  idleFlowQueue,
  subscribe,
}) => {
  const variables = {
    queueName: idleFlowQueue.name,
    state: "WAITING",
  } as const;

  const first = await subscribe(QUEUE_JOBS_LIVE, variables);
  const firstEvent = await first.nextEvent();

  const second = await subscribe(QUEUE_JOBS_LIVE, variables);

  await expect(second.nextEvent()).resolves.toStrictEqual(firstEvent);
});

it("starts again for a subscriber that arrives after the last one left", async ({
  idleFlowQueue,
  subscribe,
}) => {
  const variables = {
    queueName: idleFlowQueue.name,
    state: "WAITING",
  } as const;

  const first = await subscribe(QUEUE_JOBS_LIVE, variables);

  await first.nextEvent();
  await first.leave();

  const { id } = await idleFlowQueue.add("job", {});
  const second = await subscribe(QUEUE_JOBS_LIVE, variables);

  await expect(second.nextEvent()).resolves.toStrictEqual({
    data: {
      queueJobsLive: {
        __typename: "QueueJobsSnapshot",
        queue: { name: idleFlowQueue.name, kind: "FLOW" },
        jobPage: { total: 1, jobs: [{ id, mediaItem: null }] },
      },
    },
  });
});

it.for([
  { field: "queueJobsLive", document: QUEUE_JOBS_LIVE, state: "WAITING" },
  { field: "jobLive", document: JOB_LIVE, jobId: "1" },
])(
  "refuses $field for an unknown queue",
  async ({ field, document, ...variables }, { subscribeAs }) => {
    await expect(
      subscribeAs({ kind: "service" }, document as DocumentNode, {
        queueName: "nope",
        ...variables,
      }),
    ).resolves.toStrictEqual({ errors: [{ path: field, code: "NOT_FOUND" }] });
  },
);

it.for([
  { field: "queuesLive", document: QUEUES_LIVE, variables: {} },
  {
    field: "queueJobsLive",
    document: QUEUE_JOBS_LIVE,
    variables: { queueName: PLUGIN_QUEUE, state: "WAITING" },
  },
  {
    field: "jobLive",
    document: JOB_LIVE,
    variables: { queueName: PLUGIN_QUEUE, jobId: "1" },
  },
])(
  "denies $field to a manager",
  async ({ field, document, variables }, { subscribeAs }) => {
    await expect(
      subscribeAs(MANAGER, document as DocumentNode, variables),
    ).resolves.toStrictEqual({
      errors: [{ path: field, code: "UNAUTHORIZED" }],
    });
  },
);

it("allows queuesLive to a user who can read queues", async ({
  subscribeAs,
  userWith,
}) => {
  const subscription = await subscribeAs(
    userWith({ queue: ["read"] }),
    QUEUES_LIVE,
    {},
  );

  expect.assert("nextEvent" in subscription);

  await expect(subscription.nextEvent()).resolves.toStrictEqual({
    data: { queuesLive: { __typename: "QueuesSnapshot", queues: [] } },
  });
});
