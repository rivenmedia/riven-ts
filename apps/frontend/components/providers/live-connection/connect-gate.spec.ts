import { expect, it, onTestFinished, vi } from "vitest";

import { logger } from "#lib/logger.ts";

import { connectAfter, whenReadyToConnect } from "./connect-gate.ts";

const trackReady = () => {
  const state = { isReady: false };

  void whenReadyToConnect().then(() => {
    state.isReady = true;
  });

  return state;
};

const useFakeClock = () => {
  vi.useFakeTimers();
  vi.spyOn(logger, "warn").mockReturnValue(undefined);

  onTestFinished(() => {
    connectAfter(Promise.resolve());
    vi.useRealTimers();
    vi.restoreAllMocks();
  });
};

it("connects once whatever held the connection back has settled", async () => {
  useFakeClock();

  const { promise, resolve } = Promise.withResolvers<undefined>();

  connectAfter(promise);

  const ready = trackReady();

  await vi.advanceTimersByTimeAsync(1000);

  expect(ready.isReady).toBe(false);

  resolve(undefined);

  await vi.advanceTimersByTimeAsync(0);

  expect(ready.isReady).toBe(true);
  expect(vi.getTimerCount()).toBe(0);
  expect(logger.warn).not.toHaveBeenCalled();
});

it("connects anyway after 10 s, and says so, if whatever held the connection back never settles", async () => {
  useFakeClock();

  connectAfter(Promise.withResolvers<undefined>().promise);

  const ready = trackReady();

  await vi.advanceTimersByTimeAsync(9999);

  expect(ready.isReady).toBe(false);

  await vi.advanceTimersByTimeAsync(1);

  expect(ready.isReady).toBe(true);
  expect(logger.warn).toHaveBeenCalledWith(
    "The mock service worker didn't start within 10 s, so the live updates go to Riven",
  );
});
