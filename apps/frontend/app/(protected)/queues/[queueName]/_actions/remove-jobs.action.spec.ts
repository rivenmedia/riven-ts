import { expect, it, vi } from "vitest";

import { REMOVE_QUEUE_JOBS } from "../_mutations/remove-queue-jobs.mutation.ts";
import { removeJobs } from "./remove-jobs.action.ts";

import type { JobBatchResult } from "#app/_types/__generated__/graphql.ts";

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

it.beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, "error").mockReturnValue(undefined);
  mocks.getSession.mockResolvedValue({
    data: { user: { id: "user-1" }, session: { id: "session-1" } },
  });
  mocks.hasPermission.mockResolvedValue({ data: { success: true } });
});

const batchResult = () =>
  ({
    __typename: "JobBatchResult",
    succeeded: ["49012"],
    failed: [
      {
        __typename: "JobBatchFailure",
        id: "48702",
        reason: "Part of a flow",
      },
    ],
  }) satisfies JobBatchResult;

it("removes jobs and returns Riven's outcome", async () => {
  mocks.mutate.mockResolvedValue({ data: { removeQueueJobs: batchResult() } });

  await expect(
    removeJobs({ queueName: "process-media-item", jobIds: ["49012", "48702"] }),
  ).resolves.toStrictEqual({ data: batchResult() });

  expect(mocks.mutate).toHaveBeenCalledExactlyOnceWith({
    mutation: REMOVE_QUEUE_JOBS,
    variables: { queueName: "process-media-item", jobIds: ["49012", "48702"] },
  });
});

it("needs the queue manage permission", async () => {
  mocks.hasPermission.mockResolvedValue({ data: { success: false } });

  const result = await removeJobs({
    queueName: "process-media-item",
    jobIds: ["49012"],
  });

  expect(mocks.hasPermission).toHaveBeenCalledExactlyOnceWith({
    permissions: { queue: ["manage"] },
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
  mocks.mutate.mockResolvedValue({ data: undefined });

  const result = await removeJobs({ queueName: "scrape-item", jobIds: ["1"] });

  expect(result.serverError).toBeDefined();
});
