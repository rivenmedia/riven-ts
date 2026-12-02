import { gql } from "@apollo/client";
import { Queue } from "bullmq";
import { setTimeout } from "node:timers/promises";
import { expect, onTestFinished, vi } from "vitest";

import { it as baseIt } from "#__tests__/test-context.ts";
import { ProcessMediaItemFlow } from "#message-queue/flows/process-media-item/process-media-item.schema.ts";
import { flow } from "#message-queue/flows/producer.ts";
import { RequestStreamLinkFlow } from "#message-queue/flows/request-stream-link/request-stream-link.schema.ts";

import type {
  QueueQueriesSpecQueueJobQuery,
  QueueQueriesSpecQueueJobQueryVariables,
  QueueQueriesSpecQueueJobsQuery,
  QueueQueriesSpecQueueJobsQueryVariables,
  QueueQueriesSpecQueueQuery,
  QueueQueriesSpecQueueQueryVariables,
  QueueQueriesSpecQueuesQuery,
  QueueQueriesSpecQueuesQueryVariables,
} from "./queries.spec.typegen.ts";
import type { TypedDocumentNode } from "@apollo/client";

const QUEUES: TypedDocumentNode<
  QueueQueriesSpecQueuesQuery,
  QueueQueriesSpecQueuesQueryVariables
> = gql`
  query QueueQueriesSpecQueues {
    queues {
      name
      kind
      isPaused
      counts {
        waiting
        failed
        paused
      }
      plugin {
        id
        displayName
      }
    }
  }
`;

const QUEUE: TypedDocumentNode<
  QueueQueriesSpecQueueQuery,
  QueueQueriesSpecQueueQueryVariables
> = gql`
  query QueueQueriesSpecQueue($name: ID!) {
    queue(name: $name) {
      name
      kind
      plugin {
        id
      }
    }
  }
`;

const QUEUE_JOBS: TypedDocumentNode<
  QueueQueriesSpecQueueJobsQuery,
  QueueQueriesSpecQueueJobsQueryVariables
> = gql`
  query QueueQueriesSpecQueueJobs(
    $queueName: ID!
    $state: JobState!
    $page: Int
  ) {
    queueJobs(queueName: $queueName, state: $state, page: $page) {
      page
      pageCount
      total
      pageSize
      jobs {
        id
        state
        runAt
        delayReason
        mediaItem {
          ... on Movie {
            id
            title
          }
        }
      }
    }
  }
`;

const QUEUE_JOB: TypedDocumentNode<
  QueueQueriesSpecQueueJobQuery,
  QueueQueriesSpecQueueJobQueryVariables
> = gql`
  query QueueQueriesSpecQueueJob($queueName: ID!, $jobId: ID!) {
    queueJob(queueName: $queueName, jobId: $jobId) {
      id
      state
      runAt
      flow {
        id
        queueName
        state
        parentId
        parentQueueName
        hiddenChildCount
        queueKnown
      }
      logs {
        lines
        total
      }
    }
  }
`;

const PLUGIN_EVENT = "riven.media-item.scrape.requested";

const it = baseIt
  .extend(
    "execute",
    ({ gqlContext, gqlServer }) =>
      async <TResult, TVariables extends Record<string, unknown>>(
        query: TypedDocumentNode<TResult, TVariables>,
        variables: TVariables,
      ) => {
        const response = await gqlServer.executeOperation<TResult, TVariables>(
          { query, variables },
          { contextValue: gqlContext },
        );

        expect.assert(response.body.kind === "single");
        expect(response.body.singleResult.errors).toBeUndefined();

        // Results are built from null-prototype objects,
        // which are cloned into plain objects for strict equality checks.
        return structuredClone(response.body.singleResult.data) as TResult;
      },
  )
  .extend("idleFlowQueue", async ({ createFlowWorker }) => {
    const { queue, worker } = createFlowWorker(ProcessMediaItemFlow, vi.fn());

    // Close the worker so that added jobs stay in the state they are added in.
    await worker.close();

    return queue;
  })
  .extend("idleChildQueue", async ({ createFlowWorker }) => {
    const { queue, worker } = createFlowWorker(RequestStreamLinkFlow, vi.fn());

    await worker.close();

    return queue;
  });

it("lists the queues that have metadata", async ({
  createFlowWorker,
  createPluginWorker,
  execute,
  mockQueue,
}) => {
  createFlowWorker(ProcessMediaItemFlow, vi.fn());
  createPluginWorker(PLUGIN_EVENT, "test", vi.fn());
  createPluginWorker(PLUGIN_EVENT, "@repo/plugin-tmdb", vi.fn());

  await mockQueue.add("job", {});

  await expect(execute(QUEUES, {})).resolves.toStrictEqual({
    queues: [
      {
        name: "process-media-item",
        kind: "FLOW",
        isPaused: false,
        counts: { waiting: 0, failed: 0, paused: 0 },
        plugin: null,
      },
      {
        name: `${PLUGIN_EVENT}.plugin[test]`,
        kind: "PLUGIN",
        isPaused: false,
        counts: { waiting: 0, failed: 0, paused: 0 },
        plugin: { id: "test", displayName: "test" },
      },
      {
        name: `${PLUGIN_EVENT}.plugin[@repo/plugin-tmdb]`,
        kind: "PLUGIN",
        isPaused: false,
        counts: { waiting: 0, failed: 0, paused: 0 },
        plugin: {
          id: "@repo/plugin-tmdb",
          displayName: "TMDB",
        },
      },
    ],
  });
});

it("counts the jobs of a queue", async ({ execute, idleFlowQueue }) => {
  await idleFlowQueue.addBulk([
    { name: "job", data: {} },
    { name: "job", data: {} },
  ]);

  const { queues } = await execute(QUEUES, {});

  expect(queues[0]?.counts).toStrictEqual({
    waiting: 2,
    failed: 0,
    paused: 0,
  });
});

it("returns a plugin queue by name", async ({
  createPluginWorker,
  execute,
}) => {
  createPluginWorker(PLUGIN_EVENT, "test", vi.fn());

  await expect(
    execute(QUEUE, { name: `${PLUGIN_EVENT}.plugin[test]` }),
  ).resolves.toStrictEqual({
    queue: {
      name: `${PLUGIN_EVENT}.plugin[test]`,
      kind: "PLUGIN",
      plugin: { id: "test" },
    },
  });
});

it("returns null for an unknown queue", async ({ execute }) => {
  await expect(execute(QUEUE, { name: "nope" })).resolves.toStrictEqual({
    queue: null,
  });
});

it("returns null for the jobs of an unknown queue", async ({ execute }) => {
  await expect(
    execute(QUEUE_JOBS, { queueName: "nope", state: "WAITING" }),
  ).resolves.toStrictEqual({ queueJobs: null });
});

it("lists waiting jobs oldest first", async ({ execute, idleFlowQueue }) => {
  for (const name of ["first", "second", "third"]) {
    await idleFlowQueue.add(name, {});
  }

  const { queueJobs } = await execute(QUEUE_JOBS, {
    queueName: idleFlowQueue.name,
    state: "WAITING",
  });

  expect(queueJobs?.jobs.map(({ id }) => id)).toStrictEqual(["1", "2", "3"]);
});

it("lists failed jobs newest first", async ({ createFlowWorker, execute }) => {
  const { queue } = createFlowWorker(ProcessMediaItemFlow, () => {
    throw new Error("Failed");
  });

  for (const name of ["first", "second", "third"]) {
    const job = await queue.add(name, {});

    await vi.waitFor(async () => {
      await expect(job.getState()).resolves.toBe("failed");
    });
  }

  const { queueJobs } = await execute(QUEUE_JOBS, {
    queueName: queue.name,
    state: "FAILED",
  });

  expect(queueJobs?.jobs.map(({ id }) => id)).toStrictEqual(["3", "2", "1"]);
});

it("lists delayed jobs soonest first", async ({ execute, idleFlowQueue }) => {
  for (const delay of [30_000, 10_000, 20_000]) {
    await idleFlowQueue.add("job", {}, { delay });
  }

  const { queueJobs } = await execute(QUEUE_JOBS, {
    queueName: idleFlowQueue.name,
    state: "DELAYED",
  });

  expect(queueJobs?.jobs.map(({ id }) => id)).toStrictEqual(["2", "3", "1"]);
});

it("runs a retrying job one backoff after its attempt failed", async ({
  createFlowWorker,
  execute,
}) => {
  const backoff = 60_000;
  const attemptDuration = 100;

  const { queue } = createFlowWorker(ProcessMediaItemFlow, async () => {
    await setTimeout(attemptDuration);

    throw new Error("Failed");
  });

  const job = await queue.add(
    "job",
    {},
    { attempts: 2, backoff: { type: "fixed", delay: backoff } },
  );

  expect.assert(job.id);

  await vi.waitFor(async () => {
    await expect(job.getState()).resolves.toBe("delayed");
  });

  const delayedAt = Date.now();

  const [{ queueJobs }, { queueJob }] = await Promise.all([
    execute(QUEUE_JOBS, { queueName: queue.name, state: "DELAYED" }),
    execute(QUEUE_JOB, { queueName: queue.name, jobId: job.id }),
  ]);

  const [listedJob] = queueJobs?.jobs ?? [];

  expect(listedJob?.delayReason).toBe("RETRY_BACKOFF");
  expect(queueJob?.runAt).toBe(listedJob?.runAt);

  expect.assert(listedJob?.runAt);

  const runAt = Date.parse(listedJob.runAt);

  // The backoff starts when the attempt fails, not when the job was added.
  expect(runAt).toBeGreaterThanOrEqual(
    job.timestamp + attemptDuration + backoff,
  );
  expect(runAt).toBeLessThanOrEqual(delayedAt + backoff);
});

it("separates the jobs of a paused queue from waiting jobs", async ({
  execute,
  idleFlowQueue,
}) => {
  await idleFlowQueue.add("before-pause", {});
  await idleFlowQueue.pause();
  await idleFlowQueue.add("after-pause", {});

  const [{ queues }, { queueJobs: waiting }, { queueJobs: paused }] =
    await Promise.all([
      execute(QUEUES, {}),
      execute(QUEUE_JOBS, { queueName: idleFlowQueue.name, state: "WAITING" }),
      execute(QUEUE_JOBS, { queueName: idleFlowQueue.name, state: "PAUSED" }),
    ]);

  expect(queues[0]).toMatchObject({
    isPaused: true,
    counts: { waiting: 0, paused: 2 },
  });
  expect(waiting).toMatchObject({ total: 0, jobs: [] });
  expect(paused?.total).toBe(2);
  expect(paused?.jobs.map(({ state }) => state)).toStrictEqual([
    "PAUSED",
    "PAUSED",
  ]);

  const { queueJob } = await execute(QUEUE_JOB, {
    queueName: idleFlowQueue.name,
    jobId: "1",
  });

  expect(queueJob?.state).toBe("PAUSED");
  expect(queueJob?.flow).toMatchObject([{ id: "1", state: "PAUSED" }]);
});

it("returns the last page for a page past the end", async ({
  execute,
  idleFlowQueue,
}) => {
  await idleFlowQueue.addBulk(
    Array.from({ length: 30 }, () => ({ name: "job", data: {} })),
  );

  const { queueJobs } = await execute(QUEUE_JOBS, {
    queueName: idleFlowQueue.name,
    state: "WAITING",
    page: 999,
  });

  expect(queueJobs).toMatchObject({
    page: 2,
    pageCount: 2,
    total: 30,
    pageSize: 25,
  });
  expect(queueJobs?.jobs).toHaveLength(5);
});

it("returns the first page for a page before the start", async ({
  execute,
  idleFlowQueue,
}) => {
  await idleFlowQueue.addBulk(
    Array.from({ length: 30 }, () => ({ name: "job", data: {} })),
  );

  const { queueJobs } = await execute(QUEUE_JOBS, {
    queueName: idleFlowQueue.name,
    state: "WAITING",
    page: 0,
  });

  expect(queueJobs?.page).toBe(1);
  expect(queueJobs?.jobs).toHaveLength(25);
});

it("resolves the media item of a job from its context", async ({
  execute,
  factories: { movieFactory },
  idleFlowQueue,
}) => {
  const movie = await movieFactory.createOne({ title: "A Movie" });

  await idleFlowQueue.add(
    "job",
    {},
    { rivenContext: { mediaItemId: movie.id } },
  );
  await idleFlowQueue.add("job", {});

  const { queueJobs } = await execute(QUEUE_JOBS, {
    queueName: idleFlowQueue.name,
    state: "WAITING",
  });

  expect(queueJobs?.jobs).toStrictEqual([
    {
      id: "1",
      state: "WAITING",
      runAt: null,
      delayReason: null,
      mediaItem: { id: movie.id, title: "A Movie" },
    },
    {
      id: "2",
      state: "WAITING",
      runAt: null,
      delayReason: null,
      mediaItem: null,
    },
  ]);
});

it("returns the whole flow of a job", async ({ execute, idleFlowQueue }) => {
  const { job: root, children } = await flow.add({
    name: "root",
    queueName: idleFlowQueue.name,
    children: [
      {
        name: "child",
        queueName: idleFlowQueue.name,
        children: [{ name: "grandchild", queueName: idleFlowQueue.name }],
      },
    ],
  });

  const child = children?.[0];
  const grandchild = child?.children?.[0];

  expect.assert(root.id);
  expect.assert(child?.job.id);
  expect.assert(grandchild?.job.id);

  const { queueJob } = await execute(QUEUE_JOB, {
    queueName: idleFlowQueue.name,
    jobId: child.job.id,
  });

  expect(
    queueJob?.flow.map(({ id, parentId, parentQueueName }) => ({
      id,
      parentId,
      parentQueueName,
    })),
  ).toStrictEqual([
    { id: root.id, parentId: null, parentQueueName: null },
    {
      id: child.job.id,
      parentId: root.id,
      parentQueueName: idleFlowQueue.name,
    },
    {
      id: grandchild.job.id,
      parentId: child.job.id,
      parentQueueName: idleFlowQueue.name,
    },
  ]);
});

it("names each flow job's parent queue when ids repeat across queues", async ({
  execute,
  idleChildQueue,
  idleFlowQueue,
}) => {
  await flow.add({
    name: "root",
    queueName: idleFlowQueue.name,
    opts: { jobId: "job-7" },
    children: [
      {
        name: "child",
        queueName: idleChildQueue.name,
        opts: { jobId: "job-7" },
        children: [
          {
            name: "grandchild",
            queueName: idleFlowQueue.name,
            opts: { jobId: "job-9" },
          },
        ],
      },
    ],
  });

  const { queueJob } = await execute(QUEUE_JOB, {
    queueName: idleFlowQueue.name,
    jobId: "job-9",
  });

  expect(
    queueJob?.flow.map(({ id, queueName, parentId, parentQueueName }) => ({
      id,
      queueName,
      parentId,
      parentQueueName,
    })),
  ).toStrictEqual([
    {
      id: "job-7",
      queueName: idleFlowQueue.name,
      parentId: null,
      parentQueueName: null,
    },
    {
      id: "job-7",
      queueName: idleChildQueue.name,
      parentId: "job-7",
      parentQueueName: idleFlowQueue.name,
    },
    {
      id: "job-9",
      queueName: idleFlowQueue.name,
      parentId: "job-7",
      parentQueueName: idleChildQueue.name,
    },
  ]);
});

it("counts the children left out of a flow", async ({
  execute,
  idleFlowQueue,
}) => {
  const { job: root } = await flow.add({
    name: "root",
    queueName: idleFlowQueue.name,
    children: Array.from({ length: 60 }, () => ({
      name: "child",
      queueName: idleFlowQueue.name,
    })),
  });

  expect.assert(root.id);

  const { queueJob } = await execute(QUEUE_JOB, {
    queueName: idleFlowQueue.name,
    jobId: root.id,
  });

  expect(queueJob?.flow).toHaveLength(51);
  expect(queueJob?.flow[0]).toMatchObject({
    id: root.id,
    hiddenChildCount: 10,
  });
});

it("shows failed children before completed ones in a large flow", async ({
  createFlowWorker,
  execute,
  idleFlowQueue,
}) => {
  const { queue: childQueue } = createFlowWorker(
    RequestStreamLinkFlow,
    ({ job }: { job: { name: string } }) => {
      if (job.name === "failing") {
        throw new Error("Failed");
      }

      return null;
    },
  );

  const { job: root, children = [] } = await flow.add({
    name: "root",
    queueName: idleFlowQueue.name,
    children: [
      ...Array.from({ length: 59 }, () => ({
        name: "succeeding",
        queueName: childQueue.name,
      })),
      { name: "failing", queueName: childQueue.name },
    ],
  });

  const failingChild = children.find(({ job }) => job.name === "failing");

  expect.assert(root.id);
  expect.assert(failingChild?.job.id);

  await vi.waitFor(async () => {
    await expect(
      childQueue.getJobCounts("completed", "failed"),
    ).resolves.toStrictEqual({ completed: 59, failed: 1 });
  });

  const { queueJob } = await execute(QUEUE_JOB, {
    queueName: idleFlowQueue.name,
    jobId: root.id,
  });

  expect(queueJob?.flow[0]).toMatchObject({
    id: root.id,
    hiddenChildCount: 10,
  });
  expect(queueJob?.flow[1]).toMatchObject({
    id: failingChild.job.id,
    state: "FAILED",
  });
});

it("returns the last 500 log lines", async ({ execute, idleFlowQueue }) => {
  const job = await idleFlowQueue.add("job", {});

  expect.assert(job.id);

  for (let line = 1; line <= 600; line += 1) {
    await job.log(`line ${line.toString()}`);
  }

  const { queueJob } = await execute(QUEUE_JOB, {
    queueName: idleFlowQueue.name,
    jobId: job.id,
  });

  expect(queueJob?.logs.total).toBe(600);
  expect(queueJob?.logs.lines).toHaveLength(500);
  expect(queueJob?.logs.lines.at(-1)).toBe("line 600");
});

it("lists a plugin's fetch queue and resolves its jobs in a flow", async ({
  createPluginWorker,
  execute,
  task,
}) => {
  const { registerExternalQueue } =
    await import("#message-queue/utilities/register-external-queue.ts");
  const { settings } = await import("#utilities/settings.ts");

  const { queue: pluginQueue, worker } = createPluginWorker(
    PLUGIN_EVENT,
    "@repo/plugin-test",
    vi.fn(),
  );

  await worker.close();

  const fetchQueueName = `@repo/plugin-test-TestAPI-${task.id}-fetch-queue`;
  const fetchQueue = new Queue(fetchQueueName, {
    connection: { url: settings.redisUrl },
  });

  onTestFinished(async () => {
    await fetchQueue.close();
  });

  registerExternalQueue(fetchQueue, {
    kind: "fetch",
    pluginId: "@repo/plugin-test",
  });

  const { job: root, children = [] } = await flow.add({
    name: "hook",
    queueName: pluginQueue.name,
    children: [{ name: "fetch", queueName: fetchQueueName }],
  });

  const fetchJob = children[0]?.job;

  expect.assert(root.id);
  expect.assert(fetchJob?.id);

  const [{ queue }, { queueJob }] = await Promise.all([
    execute(QUEUE, { name: fetchQueueName }),
    execute(QUEUE_JOB, { queueName: fetchQueueName, jobId: fetchJob.id }),
  ]);

  expect(queue).toStrictEqual({
    name: fetchQueueName,
    kind: "FETCH",
    plugin: { id: "@repo/plugin-test" },
  });
  expect(queueJob?.id).toBe(fetchJob.id);
  expect(
    queueJob?.flow.map(({ id, queueName, queueKnown }) => ({
      id,
      queueName,
      queueKnown,
    })),
  ).toStrictEqual([
    { id: root.id, queueName: pluginQueue.name, queueKnown: true },
    { id: fetchJob.id, queueName: fetchQueueName, queueKnown: true },
  ]);
});

it("flags a flow job whose queue Riven doesn't know", async ({
  execute,
  idleFlowQueue,
  task,
}) => {
  const unknownQueueName = `unregistered-${task.id}`;

  const { job: root, children = [] } = await flow.add({
    name: "root",
    queueName: idleFlowQueue.name,
    children: [{ name: "child", queueName: unknownQueueName }],
  });

  const child = children[0]?.job;

  expect.assert(root.id);
  expect.assert(child?.id);

  const { queueJob } = await execute(QUEUE_JOB, {
    queueName: idleFlowQueue.name,
    jobId: root.id,
  });

  expect(
    queueJob?.flow.map(({ id, queueName, queueKnown }) => ({
      id,
      queueName,
      queueKnown,
    })),
  ).toStrictEqual([
    { id: root.id, queueName: idleFlowQueue.name, queueKnown: true },
    { id: child.id, queueName: unknownQueueName, queueKnown: false },
  ]);
});

it("returns null for an unknown job", async ({ execute, idleFlowQueue }) => {
  await expect(
    execute(QUEUE_JOB, { queueName: idleFlowQueue.name, jobId: "nope" }),
  ).resolves.toStrictEqual({ queueJob: null });
});

it("lists the queues for a caller with the queue read permission", async ({
  gqlExecuteAs,
  idleFlowQueue,
  userWith,
}) => {
  await expect(
    gqlExecuteAs(userWith({ queue: ["read"] }), QUEUES, {}),
  ).resolves.toMatchObject({
    data: { queues: [{ name: idleFlowQueue.name }] },
    errors: [],
  });
});

it("denies the queues to a manager", async ({ gqlExecuteAs }) => {
  await expect(
    gqlExecuteAs(
      { kind: "user", userId: "user-id", role: "manager" },
      QUEUES,
      {},
    ),
  ).resolves.toStrictEqual({
    data: null,
    errors: [{ path: "queues", code: "UNAUTHORIZED" }],
  });
});
