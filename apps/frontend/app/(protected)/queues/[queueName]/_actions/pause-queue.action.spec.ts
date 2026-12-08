import { expect, it, vi } from "vitest";

import { PAUSE_QUEUE } from "../_mutations/pause-queue.mutation.ts";
import { pauseQueue } from "./pause-queue.action.ts";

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

it("pauses a queue and returns its summary", async () => {
  const queue = {
    __typename: "QueueSummary",
    name: "scrape-item",
    isPaused: true,
  } satisfies Partial<QueueSummary>;

  mocks.mutate.mockResolvedValue({ data: { pauseQueue: queue } });

  await expect(pauseQueue({ queueName: "scrape-item" })).resolves.toStrictEqual(
    {
      data: queue,
    },
  );

  expect(mocks.mutate).toHaveBeenCalledExactlyOnceWith({
    mutation: PAUSE_QUEUE,
    variables: { queueName: "scrape-item" },
  });
});

it("needs the queue manage permission", async () => {
  mocks.hasPermission.mockResolvedValue({ data: { success: false } });

  const result = await pauseQueue({ queueName: "scrape-item" });

  expect(mocks.hasPermission).toHaveBeenCalledExactlyOnceWith({
    permissions: { queue: ["manage"] },
  });
  expect(result.serverError).toBeDefined();
  expect(mocks.mutate).not.toHaveBeenCalled();
});

it("fails when Riven sends no data", async () => {
  mocks.mutate.mockResolvedValue({ data: undefined });

  const result = await pauseQueue({ queueName: "scrape-item" });

  expect(result.serverError).toBeDefined();
});
