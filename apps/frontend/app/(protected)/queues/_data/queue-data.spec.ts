import { HttpResponse } from "msw/http";
import { setupServer } from "msw/node";
import { it as baseIt, expect, vi } from "vitest";

import { logger } from "#lib/logger.ts";
import { api } from "#mocks/graphql.ts";
import {
  createQueueThroughputHandler,
  queueHandlers,
  toQueueJobDetailResult,
} from "#mocks/handlers/queues.handler.ts";

import * as fixtures from "../_fixtures/fixture-data.ts";
import { sampleThroughput } from "../_fixtures/throughput.fixture.ts";
import { GET_QUEUE_JOB } from "./get-queue-job.query.ts";
import { GET_QUEUE_THROUGHPUT } from "./get-queue-throughput.query.ts";
import { GET_QUEUE } from "./get-queues.query.ts";
import {
  JOB_PAGE_SIZE,
  getJob,
  getJobs,
  getQueue,
  getQueues,
  getThroughput,
} from "./queue-data.ts";

// A client per query, as `registerApolloClient` makes one per request
vi.mock(import("#lib/graphql/client.ts"), async () => {
  const { createClient } = await import("#lib/graphql/create-client.ts");

  return {
    query: async (options) => createClient(() => null).query(options),
  };
});

const it = baseIt
  .extend("server", { auto: true }, ({}, { onCleanup }) => {
    const server = setupServer(...queueHandlers);

    server.listen({ onUnhandledFrame: "error" });

    onCleanup(() => {
      server.close();
    });

    return server;
  })
  .extend("logError", ({}, { onCleanup }) => {
    const logError = vi.spyOn(logger, "error").mockReturnValue(undefined);

    onCleanup(() => {
      logError.mockRestore();
    });

    return logError;
  });

const torrentio = "riven.media-item.scrape.requested.plugin[torrentio]";

it("lists every queue", async () => {
  await expect(getQueues()).resolves.toStrictEqual(fixtures.getQueues());
});

it("fetches a plugin queue by its bracketed name", async ({ server }) => {
  const receivedNames: string[] = [];

  server.use(
    api.query(GET_QUEUE, ({ variables }) => {
      receivedNames.push(variables.name);
    }),
  );

  await expect(getQueue(torrentio)).resolves.toStrictEqual(
    fixtures.getQueue(torrentio),
  );

  expect(receivedNames).toStrictEqual([torrentio]);
});

it("returns undefined for an unknown queue", async () => {
  await expect(getQueue("nope")).resolves.toBeUndefined();
});

it("fetches a page of a queue's jobs", async () => {
  const result = await getJobs("scrape-item", "failed", 1);

  expect(result.jobs.map((job) => job.id)).toStrictEqual(
    fixtures.getJobs("scrape-item", "failed", 1).jobs.map((job) => job.id),
  );
  expect(result).toMatchObject({ total: 9, page: 1, pageCount: 1 });
  expect(JOB_PAGE_SIZE).toBe(25);
});

it("returns an empty page for an unknown queue", async () => {
  await expect(getJobs("nope", "waiting", 1)).resolves.toStrictEqual({
    jobs: [],
    page: 1,
    pageCount: 1,
    total: 0,
    pageSize: 25,
  });
});

it("fetches a job with its flow", async () => {
  const job = await getJob("scrape-item", "48213");

  expect(job?.flow).toStrictEqual(
    fixtures.getJob("scrape-item", "48213")?.flow,
  );
  expect(job?.logs.lines).toHaveLength(5);
  expect(job?.data.text).toContain('"step": "scrape"');
});

it("returns undefined when the job is null", async ({ server }) => {
  server.use(
    api.query(GET_QUEUE_JOB, () =>
      HttpResponse.json({ data: { queueJob: null } }),
    ),
  );

  await expect(getJob("scrape-item", "48213")).resolves.toBeUndefined();
});

it("keeps flow jobs with the same id in different queues apart", async ({
  server,
}) => {
  const job = fixtures.getJob("scrape-item", "48213");

  expect.assert(job);

  server.use(
    api.query(GET_QUEUE_JOB, () =>
      HttpResponse.json({
        data: {
          queueJob: toQueueJobDetailResult({
            ...job,
            flow: {
              id: "7",
              queueName: "process-item-request",
              state: "completed",
              hiddenChildCount: 0,
              children: [
                {
                  id: "7",
                  queueName: "scrape-item",
                  state: "failed",
                  hiddenChildCount: 0,
                  children: [],
                },
              ],
            },
          }),
        },
      }),
    ),
  );

  const result = await getJob("scrape-item", "48213");

  expect(result?.flow.queueName).toBe("process-item-request");
  expect(result?.flow.children[0]).toMatchObject({
    queueName: "scrape-item",
    state: "failed",
  });
});

it("fetches a queue's throughput for a range", async ({ server }) => {
  const receivedVariables: unknown[] = [];

  server.use(
    api.query(GET_QUEUE_THROUGHPUT, ({ variables }) => {
      receivedVariables.push(variables);
    }),
  );

  await expect(getThroughput("scrape-item", "7d")).resolves.toStrictEqual(
    sampleThroughput({ range: "7d" }),
  );

  expect(receivedVariables).toStrictEqual([
    { queueName: "scrape-item", range: "ONE_WEEK" },
  ]);
});

it("fetches every queue's throughput in the range Riven picks", async ({
  server,
}) => {
  const receivedVariables: unknown[] = [];

  server.use(
    api.query(GET_QUEUE_THROUGHPUT, ({ variables }) => {
      receivedVariables.push(variables);
    }),
  );

  const result = await getThroughput(undefined, null);

  expect(receivedVariables).toStrictEqual([{ queueName: null, range: null }]);
  expect.assert(result !== "unavailable");
  expect(result.range).toBe("14d");
});

it("returns unavailable and logs the error when Riven can't reach Redis", async ({
  server,
  logError,
}) => {
  server.use(createQueueThroughputHandler(() => "unavailable"));

  await expect(getThroughput("scrape-item", "24h")).resolves.toBe(
    "unavailable",
  );

  expect(logError).toHaveBeenCalledExactlyOnceWith(
    "Failed to fetch the queue throughput",
    expect.objectContaining({ message: "Queue data is unavailable" }),
  );
});

it("returns unavailable and logs the error when the request fails", async ({
  server,
  logError,
}) => {
  server.use(api.query(GET_QUEUE_THROUGHPUT, () => HttpResponse.error()));

  await expect(getThroughput(undefined, "24h")).resolves.toBe("unavailable");

  expect(logError).toHaveBeenCalledExactlyOnceWith(
    "Failed to fetch the queue throughput",
    expect.objectContaining({ message: "fetch failed" }),
  );
});
