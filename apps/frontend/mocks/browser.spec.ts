import { expect, it, onTestFinished, vi } from "vitest";

import { logger } from "#lib/logger.ts";

import { startBrowserMocks } from "./browser.ts";

import type { SetupWorker } from "msw/browser";

/** Silences the logger's errors for one test, and records them. */
const spyOnErrors = () => {
  vi.spyOn(logger, "error").mockReturnValue(undefined);

  onTestFinished(() => {
    vi.restoreAllMocks();
  });
};

// A worker that only starts, as `setupWorker` can't run outside a browser
const createWorker = () => ({
  start: vi.fn<SetupWorker["start"]>(),
});

it("starts the worker, passing through whatever it doesn't mock", async () => {
  const worker = createWorker();

  worker.start.mockResolvedValue(undefined);

  await startBrowserMocks(() => worker);

  expect(worker.start).toHaveBeenCalledExactlyOnceWith({
    onUnhandledFrame: "bypass",
    quiet: true,
  });
});

it("logs a worker that fails to start, rather than rejecting", async () => {
  const worker = createWorker();
  const error = new Error("Service workers aren't supported");

  worker.start.mockRejectedValue(error);
  spyOnErrors();

  await expect(startBrowserMocks(() => worker)).resolves.toBeUndefined();

  expect(logger.error).toHaveBeenCalledWith(
    "The mock service worker didn't start, so the live updates go to Riven",
    error,
  );
});

it("logs a worker that can't be set up, rather than rejecting", async () => {
  spyOnErrors();

  // Outside a browser, as here, `setupWorker` throws
  await expect(startBrowserMocks()).resolves.toBeUndefined();

  expect(logger.error).toHaveBeenCalledOnce();
});
