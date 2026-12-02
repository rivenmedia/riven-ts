import { expect, it, vi } from "vitest";

import { connectAfter } from "#components/providers/live-connection/connect-gate.ts";
import { startBrowserMocks } from "#mocks/browser.ts";

vi.mock(
  import("#components/providers/live-connection/connect-gate.ts"),
  () => ({
    connectAfter: vi.fn<(ready: Promise<unknown>) => void>(),
  }),
);

vi.mock(import("#mocks/browser.ts"), () => ({
  startBrowserMocks: vi.fn<() => Promise<undefined>>(() =>
    Promise.resolve(undefined),
  ),
}));

const runInstrumentation = async (enableMocks: "true" | "false") => {
  vi.stubEnv("ENABLE_MOCKS", enableMocks);
  vi.resetModules();

  await import("./instrumentation-client.ts");
};

it("starts no mocks when they're off", async () => {
  await runInstrumentation("false");

  expect(connectAfter).not.toHaveBeenCalled();
  expect(startBrowserMocks).not.toHaveBeenCalled();
});

it("holds the live connection back until the mock worker has started", async () => {
  await runInstrumentation("true");

  expect(connectAfter).toHaveBeenCalledOnce();

  const [started] = vi.mocked(connectAfter).mock.calls[0] ?? [];

  await expect(started).resolves.toBeUndefined();

  expect(startBrowserMocks).toHaveBeenCalledOnce();
});
