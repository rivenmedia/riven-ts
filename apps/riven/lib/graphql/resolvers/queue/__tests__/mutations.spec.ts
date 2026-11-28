import { gql } from "@apollo/client";
import { expect, vi } from "vitest";

import { it as baseIt } from "#__tests__/test-context.ts";
import { ProcessMediaItemFlow } from "#message-queue/flows/process-media-item/process-media-item.schema.ts";
import { flow } from "#message-queue/flows/producer.ts";
import { RequestStreamLinkFlow } from "#message-queue/flows/request-stream-link/request-stream-link.schema.ts";

import type {
  QueueMutationsSpecCleanMutation,
  QueueMutationsSpecCleanMutationVariables,
  QueueMutationsSpecPauseMutation,
  QueueMutationsSpecPauseMutationVariables,
  QueueMutationsSpecRemoveMutation,
  QueueMutationsSpecRemoveMutationVariables,
  QueueMutationsSpecResumeMutation,
  QueueMutationsSpecResumeMutationVariables,
  QueueMutationsSpecRetryMutation,
  QueueMutationsSpecRetryMutationVariables,
} from "./mutations.spec.typegen.ts";
import type { DocumentNode, TypedDocumentNode } from "@apollo/client";

const RETRY: TypedDocumentNode<
  QueueMutationsSpecRetryMutation,
  QueueMutationsSpecRetryMutationVariables
> = gql`
  mutation QueueMutationsSpecRetry($queueName: ID!, $jobIds: [ID!]!) {
    retryQueueJobs(queueName: $queueName, jobIds: $jobIds) {
      succeeded
      failed {
        id
        reason
      }
    }
  }
`;

const REMOVE: TypedDocumentNode<
  QueueMutationsSpecRemoveMutation,
  QueueMutationsSpecRemoveMutationVariables
> = gql`
  mutation QueueMutationsSpecRemove($queueName: ID!, $jobIds: [ID!]!) {
    removeQueueJobs(queueName: $queueName, jobIds: $jobIds) {
      succeeded
      failed {
        id
        reason
      }
    }
  }
`;

const PAUSE: TypedDocumentNode<
  QueueMutationsSpecPauseMutation,
  QueueMutationsSpecPauseMutationVariables
> = gql`
  mutation QueueMutationsSpecPause($queueName: ID!) {
    pauseQueue(queueName: $queueName) {
      name
      isPaused
    }
  }
`;

const RESUME: TypedDocumentNode<
  QueueMutationsSpecResumeMutation,
  QueueMutationsSpecResumeMutationVariables
> = gql`
  mutation QueueMutationsSpecResume($queueName: ID!) {
    resumeQueue(queueName: $queueName) {
      name
      isPaused
    }
  }
`;

const CLEAN: TypedDocumentNode<
  QueueMutationsSpecCleanMutation,
  QueueMutationsSpecCleanMutationVariables
> = gql`
  mutation QueueMutationsSpecClean(
    $queueName: ID!
    $state: CleanableJobState!
  ) {
    cleanQueue(queueName: $queueName, state: $state)
  }
`;

/** Each mutation, with variables for the given queue. */
const mutationsFor = (queueName: string) =>
  [
    { field: "retryQueueJobs", document: RETRY, jobIds: ["1"] },
    { field: "removeQueueJobs", document: REMOVE, jobIds: ["1"] },
    { field: "pauseQueue", document: PAUSE },
    { field: "resumeQueue", document: RESUME },
    { field: "cleanQueue", document: CLEAN, state: "FAILED" },
  ].map(
    ({
      field,
      document,
      ...variables
    }): {
      field: string;
      document: DocumentNode;
      variables: Record<string, unknown>;
    } => ({ field, document, variables: { queueName, ...variables } }),
  );

const MUTATION_FIELDS = mutationsFor("").map(({ field }) => field);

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
  .extend("failingFlowWorker", ({ createFlowWorker }) =>
    createFlowWorker(ProcessMediaItemFlow, () => {
      throw new Error("Failed");
    }),
  )
  .extend("createBlockingFlowWorker", ({ createFlowWorker }, { onCleanup }) => {
    const release = Promise.withResolvers<undefined>();

    // A worker waits for its running jobs when it closes, so they are released first.
    // This cleanup runs before the cleanup of `createFlowWorker`, which closes them.
    onCleanup(() => {
      release.resolve(undefined);
    });

    // Each job runs until it is aborted or the test ends.
    return (flowSchema: Parameters<typeof createFlowWorker>[0]) =>
      createFlowWorker(
        flowSchema,
        async ({ signal }: { signal?: AbortSignal }) =>
          new Promise((resolve, reject) => {
            void release.promise.then(resolve);

            signal?.addEventListener("abort", () => {
              reject(new Error("aborted"));
            });
          }),
      );
  });

it("retries failed top-level jobs and refuses the others", async ({
  execute,
  failingFlowWorker: { queue, worker },
}) => {
  const top = await queue.add("top", {});
  const { children } = await flow.add({
    name: "parent",
    queueName: queue.name,
    children: [{ name: "child", queueName: queue.name }],
  });

  const child = children?.[0]?.job;

  expect.assert(top.id);
  expect.assert(child?.id);

  await vi.waitFor(async () => {
    await expect(queue.getJobCounts("failed")).resolves.toStrictEqual({
      failed: 2,
    });
  });

  // Close the worker so that the retried job stays waiting.
  await worker.close();

  const { retryQueueJobs } = await execute(RETRY, {
    queueName: queue.name,
    jobIds: [top.id, child.id, "nope"],
  });

  expect(retryQueueJobs).toStrictEqual({
    succeeded: [top.id],
    failed: [
      { id: child.id, reason: "Part of a flow" },
      { id: "nope", reason: "Job not found" },
    ],
  });

  await expect(top.getState()).resolves.toBe("waiting");
  await expect(child.getState()).resolves.toBe("failed");
});

it("reports the error of a job that fails to retry", async ({
  execute,
  idleFlowQueue,
}) => {
  const job = await idleFlowQueue.add("job", {});

  expect.assert(job.id);

  const { retryQueueJobs } = await execute(RETRY, {
    queueName: idleFlowQueue.name,
    jobIds: [job.id],
  });

  expect(retryQueueJobs.succeeded).toStrictEqual([]);
  expect(retryQueueJobs.failed).toStrictEqual([
    { id: job.id, reason: expect.stringContaining(job.id) },
  ]);

  await expect(job.getState()).resolves.toBe("waiting");
});

it("refuses to remove a running job", async ({
  createBlockingFlowWorker,
  execute,
}) => {
  const { queue } = createBlockingFlowWorker(ProcessMediaItemFlow);

  const job = await queue.add("job", {});

  expect.assert(job.id);

  await vi.waitFor(async () => {
    await expect(job.getState()).resolves.toBe("active");
  });

  const { removeQueueJobs } = await execute(REMOVE, {
    queueName: queue.name,
    jobIds: [job.id],
  });

  expect(removeQueueJobs).toStrictEqual({
    succeeded: [],
    failed: [{ id: job.id, reason: "Job is running" }],
  });

  await expect(job.getState()).resolves.toBe("active");
});

it("removes a waiting parent and its running child", async ({
  createBlockingFlowWorker,
  execute,
  idleFlowQueue,
}) => {
  const { queue: childQueue } = createBlockingFlowWorker(RequestStreamLinkFlow);

  const { job: parent, children } = await flow.add({
    name: "parent",
    queueName: idleFlowQueue.name,
    children: [{ name: "child", queueName: childQueue.name }],
  });

  const child = children?.[0]?.job;

  expect.assert(parent.id);
  expect.assert(child?.id);

  await vi.waitFor(async () => {
    await expect(child.getState()).resolves.toBe("active");
  });

  const { removeQueueJobs } = await execute(REMOVE, {
    queueName: idleFlowQueue.name,
    jobIds: [parent.id],
  });

  expect(removeQueueJobs).toStrictEqual({ succeeded: [parent.id], failed: [] });

  await expect(idleFlowQueue.getJob(parent.id)).resolves.toBeUndefined();
  await expect(childQueue.getJob(child.id)).resolves.toBeUndefined();
});

it("pauses and resumes a queue", async ({ execute, idleFlowQueue }) => {
  await expect(
    execute(PAUSE, { queueName: idleFlowQueue.name }),
  ).resolves.toStrictEqual({
    pauseQueue: { name: idleFlowQueue.name, isPaused: true },
  });
  await expect(idleFlowQueue.isPaused()).resolves.toBe(true);

  await expect(
    execute(RESUME, { queueName: idleFlowQueue.name }),
  ).resolves.toStrictEqual({
    resumeQueue: { name: idleFlowQueue.name, isPaused: false },
  });
  await expect(idleFlowQueue.isPaused()).resolves.toBe(false);
});

it("cleans the failed jobs of a queue", async ({
  execute,
  failingFlowWorker: { queue },
}) => {
  await queue.addBulk([
    { name: "first", data: {} },
    { name: "second", data: {} },
    { name: "third", data: {} },
  ]);

  await vi.waitFor(async () => {
    await expect(queue.getJobCounts("failed")).resolves.toStrictEqual({
      failed: 3,
    });
  });

  await expect(
    execute(CLEAN, { queueName: queue.name, state: "FAILED" }),
  ).resolves.toStrictEqual({ cleanQueue: 3 });
  await expect(queue.getJobCounts("failed")).resolves.toStrictEqual({
    failed: 0,
  });
});

it.for(MUTATION_FIELDS)(
  "denies %s to a manager",
  async (field, { gqlExecuteAs, idleFlowQueue }) => {
    const mutation = mutationsFor(idleFlowQueue.name).find(
      (candidate) => candidate.field === field,
    );

    expect.assert(mutation);

    await expect(
      gqlExecuteAs(
        { kind: "user", userId: "user-id", role: "manager" },
        mutation.document,
        mutation.variables,
      ),
    ).resolves.toStrictEqual({
      data: null,
      errors: [{ path: field, code: "UNAUTHORIZED" }],
    });
  },
);

it.for(MUTATION_FIELDS)(
  "returns NOT_FOUND from %s for an unknown queue",
  async (field, { gqlExecuteAs, userWith }) => {
    const mutation = mutationsFor("nope").find(
      (candidate) => candidate.field === field,
    );

    expect.assert(mutation);

    await expect(
      gqlExecuteAs(
        userWith({ queue: ["manage"] }),
        mutation.document,
        mutation.variables,
      ),
    ).resolves.toStrictEqual({
      data: null,
      errors: [{ path: field, code: "NOT_FOUND" }],
    });
  },
);
