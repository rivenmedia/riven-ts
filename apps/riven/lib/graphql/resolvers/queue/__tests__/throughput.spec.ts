import { gql } from "@apollo/client";
import { Queue } from "bullmq";
import { DateTime } from "luxon";
import { expect, onTestFinished, vi } from "vitest";

import { it as baseIt } from "#__tests__/test-context.ts";
import { ProcessMediaItemFlow } from "#message-queue/flows/process-media-item/process-media-item.schema.ts";
import { RequestStreamLinkFlow } from "#message-queue/flows/request-stream-link/request-stream-link.schema.ts";
import { logger } from "#utilities/logger/logger.ts";

import type {
  QueueThroughputSpecQuery,
  QueueThroughputSpecQueryVariables,
} from "./throughput.spec.typegen.ts";
import type { TypedDocumentNode } from "@apollo/client";

const QUEUE_THROUGHPUT: TypedDocumentNode<
  QueueThroughputSpecQuery,
  QueueThroughputSpecQueryVariables
> = gql`
  query QueueThroughputSpec($queueName: ID, $range: ThroughputRange) {
    queueThroughput(queueName: $queueName, range: $range) {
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
  }
`;

/** The pinned current time, 30 seconds into its minute. */
const NOW = DateTime.utc(2026, 11, 29, 12, 30, 30);

const NOW_MINUTE = NOW.startOf("minute");

/** The ISO string of the minute that is `minutes` before the current one. */
const minutesAgo = (minutes: number) =>
  NOW_MINUTE.minus({ minutes }).toUTC().toISO();

interface SeededMetrics {
  /** Jobs that finished in the current minute. */
  current: number;
  /** Jobs per minute before the current one, newest first. */
  previous: readonly number[];
  /** How many minutes before the current one the newest point was recorded. Defaults to 0. */
  quietFor?: number;
}

const it = baseIt
  .extend(
    "execute",
    ({ gqlContext, gqlServer }) =>
      async (variables: QueueThroughputSpecQueryVariables) => {
        const response = await gqlServer.executeOperation<
          QueueThroughputSpecQuery,
          QueueThroughputSpecQueryVariables
        >({ query: QUEUE_THROUGHPUT, variables }, { contextValue: gqlContext });

        expect.assert(response.body.kind === "single");
        expect(response.body.singleResult.errors).toBeUndefined();

        const { data } = response.body.singleResult;

        expect.assert(data);

        // Results are built from null-prototype objects,
        // which are cloned into plain objects for strict equality checks.
        return structuredClone(data);
      },
  )
  .extend("pinNow", () => () => {
    vi.setSystemTime(NOW.toJSDate());

    onTestFinished(() => {
      vi.useRealTimers();
    });
  })
  .extend(
    "seedMetrics",
    () =>
      async (
        queue: Queue,
        type: "completed" | "failed",
        { current, previous, quietFor = 0 }: SeededMetrics,
      ) => {
        const client = await queue.client;
        const key = queue.toKey(`metrics:${type}`);
        const total = current + previous.reduce((sum, count) => sum + count, 0);

        await client.hset(key, {
          count: total,
          prevTS: NOW.minus({ minutes: quietFor }).toMillis(),
          prevCount: total - current,
        });

        if (previous.length > 0) {
          await client.rpush(`${key}:data`, ...previous);
        }
      },
  )
  .extend("idleFlowQueue", async ({ createFlowWorker }) => {
    const { queue, worker } = createFlowWorker(ProcessMediaItemFlow, vi.fn());

    // Close the worker so that it finishes no jobs of its own.
    await worker.close();

    return queue;
  })
  .extend("idleChildQueue", async ({ createFlowWorker }) => {
    const { queue, worker } = createFlowWorker(RequestStreamLinkFlow, vi.fn());

    await worker.close();

    return queue;
  });

it("returns the current slot from a finished job", async ({
  createFlowWorker,
  execute,
  pinNow,
}) => {
  pinNow();

  const completed = Promise.withResolvers<undefined>();
  const { queue, worker } = createFlowWorker(ProcessMediaItemFlow, async () =>
    Promise.resolve(undefined),
  );

  worker.on("completed", () => {
    completed.resolve(undefined);
  });

  await queue.add("completes", {});
  await completed.promise;

  const { queueThroughput } = await execute({
    queueName: queue.name,
    range: "ONE_HOUR",
  });

  expect(queueThroughput.slots).toHaveLength(60);
  expect(queueThroughput.slots.at(-1)).toStrictEqual({
    start: minutesAgo(0),
    end: minutesAgo(-1),
    completed: 1,
    failed: 0,
    recorded: true,
  });
});

it("sums every listed queue when no queue is named", async ({
  execute,
  idleChildQueue,
  idleFlowQueue,
  mockQueue,
  pinNow,
  seedMetrics,
}) => {
  pinNow();

  await seedMetrics(idleFlowQueue, "completed", { current: 2, previous: [4] });
  await seedMetrics(idleFlowQueue, "failed", { current: 1, previous: [0] });
  await seedMetrics(idleChildQueue, "completed", { current: 5, previous: [1] });

  // A queue without metadata isn't listed, so it isn't summed.
  await seedMetrics(mockQueue, "completed", { current: 100, previous: [100] });

  const { queueThroughput } = await execute({ range: "ONE_HOUR" });

  expect(queueThroughput.slots.slice(-2)).toStrictEqual([
    {
      start: minutesAgo(1),
      end: minutesAgo(0),
      completed: 5,
      failed: 0,
      recorded: true,
    },
    {
      start: minutesAgo(0),
      end: minutesAgo(-1),
      completed: 7,
      failed: 1,
      recorded: true,
    },
  ]);
});

it("names a queue's own slots", async ({
  execute,
  idleChildQueue,
  idleFlowQueue,
  pinNow,
  seedMetrics,
}) => {
  pinNow();

  await seedMetrics(idleFlowQueue, "completed", { current: 2, previous: [4] });
  await seedMetrics(idleChildQueue, "completed", { current: 5, previous: [1] });

  const { queueThroughput } = await execute({
    queueName: idleFlowQueue.name,
    range: "ONE_HOUR",
  });

  expect(
    queueThroughput.slots
      .slice(-2)
      .map(({ completed, failed }) => ({ completed, failed })),
  ).toStrictEqual([
    { completed: 4, failed: 0 },
    { completed: 2, failed: 0 },
  ]);
});

it("shows a queue that never failed as zero failures", async ({
  execute,
  idleFlowQueue,
  pinNow,
  seedMetrics,
}) => {
  pinNow();

  await seedMetrics(idleFlowQueue, "completed", {
    current: 1,
    previous: [2, 3, 4],
  });

  const { queueThroughput } = await execute({
    queueName: idleFlowQueue.name,
    range: "ONE_HOUR",
  });

  const recorded = queueThroughput.slots.filter((slot) => slot.recorded);

  expect(
    recorded.map(({ completed, failed }) => ({ completed, failed })),
  ).toStrictEqual([
    { completed: 4, failed: 0 },
    { completed: 3, failed: 0 },
    { completed: 2, failed: 0 },
    { completed: 1, failed: 0 },
  ]);
  expect(queueThroughput.recordingSince).toBe(minutesAgo(3));
});

it("caps an untrimmed list at the retention", async ({
  execute,
  idleFlowQueue,
  overrideRuntimeSettings,
  pinNow,
  seedMetrics,
}) => {
  pinNow();

  overrideRuntimeSettings({
    general: { queues: { metricsRetention: "ONE_HOUR" } },
  });

  await seedMetrics(idleFlowQueue, "completed", {
    current: 1,
    previous: Array.from({ length: 200 }, () => 1),
  });

  const { queueThroughput } = await execute({ queueName: idleFlowQueue.name });

  expect(queueThroughput).toMatchObject({
    retention: "ONE_HOUR",
    range: "ONE_HOUR",
    availableRanges: ["ONE_HOUR"],
    recordingSince: minutesAgo(59),
  });
  expect(queueThroughput.slots[0]?.start).toBe(minutesAgo(59));
  expect(queueThroughput.slots.every((slot) => slot.recorded)).toBe(true);
});

it("fills the quiet minutes since the newest point with zeros", async ({
  execute,
  idleFlowQueue,
  pinNow,
  seedMetrics,
}) => {
  pinNow();

  // prevTS is 90 minutes back, so its own minute holds `current`, and the list continues from the minute before
  await seedMetrics(idleFlowQueue, "completed", {
    current: 2,
    previous: [4, 6],
    quietFor: 90,
  });

  const { queueThroughput } = await execute({
    queueName: idleFlowQueue.name,
    range: "ONE_DAY",
  });

  expect(queueThroughput.recordingSince).toBe(minutesAgo(92));

  // NOW is 12:30, so prevTS is in the 11:00 slot (90 minutes back), and the 6 and 4 fall in the 10:45 slot (105 back).
  const completedBySlot = queueThroughput.slots
    .filter((slot) => slot.recorded)
    .map(({ start, completed }) => ({ start, completed }));

  expect(completedBySlot[0]).toStrictEqual({
    start: minutesAgo(105),
    completed: 10,
  });
  expect(completedBySlot[1]).toStrictEqual({
    start: minutesAgo(90),
    completed: 2,
  });
  // Every slot from there to now is recorded, with no jobs
  expect(completedBySlot.slice(2).every((slot) => slot.completed === 0)).toBe(
    true,
  );
  expect(completedBySlot.at(-1)?.start).toBe(minutesAgo(0));
});

it("reads only the range's points but keeps recordingSince at the list's oldest minute", async ({
  execute,
  idleFlowQueue,
  pinNow,
  seedMetrics,
}) => {
  pinNow();

  await seedMetrics(idleFlowQueue, "completed", {
    current: 1,
    previous: Array.from({ length: 500 }, () => 1),
  });

  const { queueThroughput } = await execute({
    queueName: idleFlowQueue.name,
    range: "ONE_HOUR",
  });

  expect(queueThroughput.recordingSince).toBe(minutesAgo(500));
  expect(queueThroughput.slots).toHaveLength(60);
  expect(
    queueThroughput.slots.every(
      (slot) => slot.recorded && slot.completed === 1,
    ),
  ).toBe(true);
});

it("falls back to the longest allowed range", async ({
  execute,
  idleFlowQueue,
}) => {
  const { queueThroughput } = await execute({
    queueName: idleFlowQueue.name,
    range: "THIRTY_DAYS",
  });

  expect(queueThroughput).toMatchObject({
    retention: "TWO_WEEKS",
    range: "TWO_WEEKS",
    availableRanges: ["ONE_HOUR", "ONE_DAY", "ONE_WEEK", "TWO_WEEKS"],
  });
  expect(queueThroughput.slots).toHaveLength(168);
});

it("reports nothing recorded", async ({ execute, idleFlowQueue }) => {
  const { queueThroughput } = await execute({
    queueName: idleFlowQueue.name,
    range: "ONE_DAY",
  });

  expect(queueThroughput.recordingSince).toBeNull();
  expect(queueThroughput.slots).toHaveLength(96);
  expect(queueThroughput.slots.some((slot) => slot.recorded)).toBe(false);
});

it("reports Redis being unavailable", async ({
  gqlExecuteAs,
  idleFlowQueue,
  userWith,
}) => {
  const loggerError = vi.spyOn(logger, "error").mockReturnValue(logger);

  vi.spyOn(Queue.prototype, "getMetrics").mockRejectedValue(
    new Error("Connection is closed."),
  );

  await expect(
    gqlExecuteAs(userWith({ queue: ["read"] }), QUEUE_THROUGHPUT, {
      queueName: idleFlowQueue.name,
    }),
  ).resolves.toStrictEqual({
    data: null,
    errors: [{ path: "queueThroughput", code: "QUEUE_BACKEND_UNAVAILABLE" }],
  });

  expect(loggerError).toHaveBeenCalledOnce();
});

it("refuses an unknown queue", async ({ gqlExecuteAs, userWith }) => {
  await expect(
    gqlExecuteAs(userWith({ queue: ["read"] }), QUEUE_THROUGHPUT, {
      queueName: "nope",
    }),
  ).resolves.toStrictEqual({
    data: null,
    errors: [{ path: "queueThroughput", code: "NOT_FOUND" }],
  });
});

it("needs queue read permission", async ({ gqlExecuteAs }) => {
  await expect(
    gqlExecuteAs(
      { kind: "user", userId: "user-id", role: "manager" },
      QUEUE_THROUGHPUT,
      {},
    ),
  ).resolves.toStrictEqual({
    data: null,
    errors: [{ path: "queueThroughput", code: "UNAUTHORIZED" }],
  });
});
