// @vitest-environment jsdom
// @vitest-environment-options {"url": "http://example.test/"}
import { act, renderHook } from "@testing-library/react";
import { expect, it, onTestFinished, vi } from "vitest";

import { useNow } from "./use-now.ts";

const serverNow = "2026-11-28T12:00:00.000Z";

/** Fakes the clock for the current test, 30 seconds after the server's time. */
const fakeClock = () => {
  vi.useFakeTimers({ now: new Date("2026-11-28T12:00:30.000Z") });
  onTestFinished(() => {
    vi.useRealTimers();
  });
};

it("returns the server's time on the first render", () => {
  fakeClock();

  const { result } = renderHook(() => useNow(serverNow));

  expect(result.current).toBe(serverNow);
});

it("returns the client's time once a second has passed", () => {
  fakeClock();

  const { result } = renderHook(() => useNow(serverNow));

  act(() => {
    vi.advanceTimersByTime(1000);
  });

  expect(result.current).toBe("2026-11-28T12:00:31.000Z");
});

it("stops ticking once unmounted", () => {
  fakeClock();

  const { unmount } = renderHook(() => useNow(serverNow));

  unmount();

  expect(vi.getTimerCount()).toBe(0);
});
