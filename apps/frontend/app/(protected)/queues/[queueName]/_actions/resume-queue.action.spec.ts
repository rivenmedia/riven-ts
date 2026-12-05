import { expect, it, vi } from "vitest";

import { RESUME_QUEUE } from "../_mutations/resume-queue.mutation.ts";
import { resumeQueue } from "./resume-queue.action.ts";

import type { QueueSummary } from "#app/_types/__generated__/graphql.ts";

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

it("resumes a queue and returns its summary", async () => {
  const queue = {
    __typename: "QueueSummary",
    name: "scrape-item",
    isPaused: false,
  } satisfies Partial<QueueSummary>;

  mocks.mutate.mockResolvedValue({ data: { resumeQueue: queue } });

  await expect(
    resumeQueue({ queueName: "scrape-item" }),
  ).resolves.toStrictEqual({
    data: queue,
  });

  expect(mocks.mutate).toHaveBeenCalledExactlyOnceWith({
    mutation: RESUME_QUEUE,
    variables: { queueName: "scrape-item" },
  });
});

it("needs the queue manage permission", async () => {
  mocks.hasPermission.mockResolvedValue({ data: { success: false } });

  const result = await resumeQueue({ queueName: "scrape-item" });

  expect(mocks.hasPermission).toHaveBeenCalledExactlyOnceWith({
    permissions: { queue: ["manage"] },
  });
  expect(result.serverError).toBeDefined();
  expect(mocks.mutate).not.toHaveBeenCalled();
});

it("fails when Riven sends no data", async () => {
  mocks.mutate.mockResolvedValue({ data: undefined });

  const result = await resumeQueue({ queueName: "scrape-item" });

  expect(result.serverError).toBeDefined();
});
