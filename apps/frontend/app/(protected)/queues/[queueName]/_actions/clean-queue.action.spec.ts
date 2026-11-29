import { expect, it, vi } from "vitest";

import { CLEAN_QUEUE } from "../_mutations/clean-queue.mutation.ts";
import { cleanQueue } from "./clean-queue.action.ts";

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

it("sends completed as Riven's enum", async () => {
  mocks.mutate.mockResolvedValue({ data: { cleanQueue: 3 } });

  await cleanQueue({ queueName: "scrape-item", state: "completed" });

  expect(mocks.mutate).toHaveBeenCalledExactlyOnceWith({
    mutation: CLEAN_QUEUE,
    variables: { queueName: "scrape-item", state: "COMPLETED" },
  });
});

it("needs the queue manage permission", async () => {
  mocks.hasPermission.mockResolvedValue({ data: { success: false } });

  const result = await cleanQueue({
    queueName: "scrape-item",
    state: "failed",
  });

  expect(mocks.hasPermission).toHaveBeenCalledExactlyOnceWith({
    permissions: { queue: ["manage"] },
  });
  expect(result.serverError).toBeDefined();
  expect(mocks.mutate).not.toHaveBeenCalled();
});

it("fails when Riven sends no data", async () => {
  mocks.mutate.mockResolvedValue({ data: undefined });

  const result = await cleanQueue({
    queueName: "scrape-item",
    state: "failed",
  });

  expect(result.serverError).toBeDefined();
});
