import { expect, it as baseIt, vi } from "vitest";

import { CLEAN_QUEUE } from "../../_mutations/clean-queue.mutation.ts";
import { PAUSE_QUEUE } from "../../_mutations/pause-queue.mutation.ts";
import { REMOVE_QUEUE_JOBS } from "../../_mutations/remove-queue-jobs.mutation.ts";
import { RESUME_QUEUE } from "../../_mutations/resume-queue.mutation.ts";
import { RETRY_QUEUE_JOBS } from "../../_mutations/retry-queue-jobs.mutation.ts";
import { cleanQueue } from "../clean-queue.action.ts";
import { pauseQueue } from "../pause-queue.action.ts";
import { removeJobs } from "../remove-jobs.action.ts";
import { resumeQueue } from "../resume-queue.action.ts";
import { retryJobs } from "../retry-jobs.action.ts";

const mocks = vi.hoisted(() => ({
  getSession: vi.fn<() => Promise<{ data: unknown }>>(),
  hasPermission:
    vi.fn<(input: { permissions: unknown }) => Promise<{ data: unknown }>>(),
  mutate: vi.fn<(options: unknown) => Promise<{ data: unknown }>>(),
}));

vi.mock(import("#lib/auth/client.ts"), () => ({
  authClient: {
    getSession: mocks.getSession,
    admin: { hasPermission: mocks.hasPermission },
  } as never,
}));

vi.mock(import("#lib/graphql/client.ts"), () => ({
  getClient: (() => ({ mutate: mocks.mutate })) as never,
}));

const it = baseIt.extend("batchResult", () => ({
  __typename: "JobBatchResult" as const,
  succeeded: ["49012"],
  failed: [
    {
      __typename: "JobBatchFailure" as const,
      id: "48702",
      reason: "Part of a flow",
    },
  ],
}));

it.beforeEach(() => {
  vi.resetAllMocks();
  mocks.getSession.mockResolvedValue({
    data: { user: { id: "user-1" }, session: { id: "session-1" } },
  });
  mocks.hasPermission.mockResolvedValue({ data: { success: true } });
});

it("retries jobs and returns Riven's outcome", async ({ batchResult }) => {
  mocks.mutate.mockResolvedValue({ data: { retryQueueJobs: batchResult } });

  await expect(
    retryJobs({ queueName: "process-media-item", jobIds: ["49012", "48702"] }),
  ).resolves.toStrictEqual({ data: batchResult });

  expect(mocks.mutate).toHaveBeenCalledExactlyOnceWith({
    mutation: RETRY_QUEUE_JOBS,
    variables: { queueName: "process-media-item", jobIds: ["49012", "48702"] },
  });
  expect(mocks.hasPermission).toHaveBeenCalledExactlyOnceWith({
    permissions: { queue: ["manage"] },
  });
});

it("removes jobs and returns Riven's outcome", async ({ batchResult }) => {
  mocks.mutate.mockResolvedValue({ data: { removeQueueJobs: batchResult } });

  await expect(
    removeJobs({ queueName: "process-media-item", jobIds: ["49012", "48702"] }),
  ).resolves.toStrictEqual({ data: batchResult });

  expect(mocks.mutate).toHaveBeenCalledExactlyOnceWith({
    mutation: REMOVE_QUEUE_JOBS,
    variables: { queueName: "process-media-item", jobIds: ["49012", "48702"] },
  });
});

it("pauses a queue", async () => {
  const queue = {
    __typename: "QueueSummary",
    name: "scrape-item",
    isPaused: true,
  };

  mocks.mutate.mockResolvedValue({ data: { pauseQueue: queue } });

  await expect(pauseQueue({ queueName: "scrape-item" })).resolves.toStrictEqual(
    { data: queue },
  );

  expect(mocks.mutate).toHaveBeenCalledExactlyOnceWith({
    mutation: PAUSE_QUEUE,
    variables: { queueName: "scrape-item" },
  });
});

it("resumes a queue", async () => {
  const queue = {
    __typename: "QueueSummary",
    name: "scrape-item",
    isPaused: false,
  };

  mocks.mutate.mockResolvedValue({ data: { resumeQueue: queue } });

  await expect(
    resumeQueue({ queueName: "scrape-item" }),
  ).resolves.toStrictEqual({ data: queue });

  expect(mocks.mutate).toHaveBeenCalledExactlyOnceWith({
    mutation: RESUME_QUEUE,
    variables: { queueName: "scrape-item" },
  });
});

it("cleans a state and returns how many jobs went", async () => {
  mocks.mutate.mockResolvedValue({ data: { cleanQueue: 7 } });

  await expect(
    cleanQueue({ queueName: "scrape-item", state: "failed" }),
  ).resolves.toStrictEqual({ data: 7 });

  expect(mocks.mutate).toHaveBeenCalledExactlyOnceWith({
    mutation: CLEAN_QUEUE,
    variables: { queueName: "scrape-item", state: "FAILED" },
  });
});

it("refuses without the manage permission", async ({ batchResult }) => {
  vi.spyOn(console, "error").mockReturnValue(undefined);
  mocks.hasPermission.mockResolvedValue({ data: { success: false } });
  mocks.mutate.mockResolvedValue({ data: { retryQueueJobs: batchResult } });

  const result = await retryJobs({
    queueName: "process-media-item",
    jobIds: ["49012"],
  });

  expect(result.serverError).toBeDefined();
  expect(mocks.mutate).not.toHaveBeenCalled();
});

it("refuses an empty list of jobs", async () => {
  const result = await removeJobs({ queueName: "scrape-item", jobIds: [] });

  expect(result.validationErrors).toBeDefined();
  expect(mocks.mutate).not.toHaveBeenCalled();
});

it("fails when Riven sends no data", async () => {
  vi.spyOn(console, "error").mockReturnValue(undefined);
  mocks.mutate.mockResolvedValue({ data: undefined });

  const result = await pauseQueue({ queueName: "scrape-item" });

  expect(result.serverError).toBeDefined();
});
