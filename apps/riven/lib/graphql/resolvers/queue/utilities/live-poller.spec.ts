import { expect, it as baseIt, vi } from "vitest";

import { LivePollers } from "./live-poller.ts";

import type { LiveEmission } from "./live-poller.ts";

const INTERVAL_MS = 1000;

type Load = () => Promise<{ count: number }>;

const it = baseIt.extend("pollers", ({}, { onCleanup }) => {
  vi.useFakeTimers();

  onCleanup(() => {
    vi.useRealTimers();
  });

  return new LivePollers({ intervalMs: () => INTERVAL_MS });
});

/** Reads every emission of an iterator in the background, until it is returned. */
function collect<T>(iterator: AsyncIterableIterator<LiveEmission<T>>) {
  const emissions: LiveEmission<T>[] = [];

  void (async () => {
    for await (const emission of iterator) {
      emissions.push(emission);
    }
  })();

  return emissions;
}

const snapshot = <T>(value: T): LiveEmission<T> => ({
  kind: "snapshot",
  value,
});

it("emits immediately and then only on change", async ({ pollers }) => {
  const load = vi
    .fn<Load>()
    .mockResolvedValueOnce({ count: 1 })
    .mockResolvedValueOnce({ count: 1 })
    .mockResolvedValue({ count: 2 });

  const iterator = pollers.subscribe("key", null, load);
  const emissions = collect(iterator);

  await vi.advanceTimersByTimeAsync(0);

  expect(emissions).toStrictEqual([snapshot({ count: 1 })]);

  await vi.advanceTimersByTimeAsync(INTERVAL_MS * 3);

  expect(emissions).toStrictEqual([
    snapshot({ count: 1 }),
    snapshot({ count: 2 }),
  ]);

  await iterator.return?.();
});

it("shares one poller per key", async ({ pollers }) => {
  const load = vi.fn<Load>(async () => Promise.resolve({ count: 1 }));

  const first = pollers.subscribe("key", null, load);
  const second = pollers.subscribe("key", null, load);

  await vi.advanceTimersByTimeAsync(INTERVAL_MS * 2);

  expect(load).toHaveBeenCalledTimes(3);

  await first.return?.();
  await second.return?.();
});

it("gives a later subscriber the last snapshot without loading again", async ({
  pollers,
}) => {
  const load = vi.fn<Load>(async () => Promise.resolve({ count: 1 }));

  const first = pollers.subscribe("key", null, load);

  await vi.advanceTimersByTimeAsync(0);

  const second = pollers.subscribe("key", null, load);

  await expect(second.next()).resolves.toStrictEqual({
    done: false,
    value: snapshot({ count: 1 }),
  });

  expect(load).toHaveBeenCalledOnce();

  await first.return?.();
  await second.return?.();
});

it("stops when the last subscriber leaves", async ({ pollers }) => {
  const load = vi.fn<Load>(async () => Promise.resolve({ count: 1 }));

  const first = pollers.subscribe("key", null, load);
  const second = pollers.subscribe("key", null, load);

  await vi.advanceTimersByTimeAsync(0);

  await first.return?.();

  expect(vi.getTimerCount()).toBe(1);

  await second.return?.();

  expect(vi.getTimerCount()).toBe(0);

  await vi.advanceTimersByTimeAsync(INTERVAL_MS * 2);

  expect(load).toHaveBeenCalledOnce();
});

it("leaves no timer behind when the last subscriber leaves during a poll", async ({
  pollers,
}) => {
  const { promise, resolve } = Promise.withResolvers<{ count: number }>();
  const iterator = pollers.subscribe("key", null, async () => promise);

  await iterator.return?.();

  resolve({ count: 1 });

  await vi.advanceTimersByTimeAsync(0);

  expect(vi.getTimerCount()).toBe(0);
});

it("ends a pending read when the subscriber leaves", async ({ pollers }) => {
  const { promise } = Promise.withResolvers<never>();
  const iterator = pollers.subscribe("key", null, async () => promise);

  const pending = iterator.next();

  await iterator.return?.();

  await expect(pending).resolves.toStrictEqual({
    done: true,
    value: undefined,
  });
});

it("starts again for a subscriber that arrives after the last one left", async ({
  pollers,
}) => {
  const load = vi.fn<Load>(async () => Promise.resolve({ count: 1 }));

  const first = pollers.subscribe("key", null, load);

  await first.next();
  await first.return?.();

  const second = pollers.subscribe("key", null, load);

  await expect(second.next()).resolves.toStrictEqual({
    done: false,
    value: snapshot({ count: 1 }),
  });

  expect(load).toHaveBeenCalledTimes(2);

  await second.return?.();
});

it("reports unavailable and recovers", async ({ pollers }) => {
  const load = vi
    .fn<Load>()
    .mockRejectedValueOnce(new Error("Connection is closed."))
    .mockRejectedValueOnce(new Error("Connection is closed."))
    .mockResolvedValue({ count: 1 });

  const iterator = pollers.subscribe("key", null, load);
  const emissions = collect(iterator);

  await vi.advanceTimersByTimeAsync(INTERVAL_MS * 3);

  expect(load).toHaveBeenCalledTimes(4);
  expect(emissions).toStrictEqual([
    { kind: "unavailable", reason: "Connection is closed." },
    snapshot({ count: 1 }),
  ]);

  await iterator.return?.();
});

it("sends a full snapshot on recovery even when nothing changed", async ({
  pollers,
}) => {
  const load = vi
    .fn<Load>()
    .mockResolvedValueOnce({ count: 1 })
    .mockRejectedValueOnce(new Error("Connection is closed."))
    .mockResolvedValue({ count: 1 });

  const iterator = pollers.subscribe("key", null, load);
  const emissions = collect(iterator);

  await vi.advanceTimersByTimeAsync(INTERVAL_MS * 3);

  expect(emissions).toStrictEqual([
    snapshot({ count: 1 }),
    { kind: "unavailable", reason: "Connection is closed." },
    snapshot({ count: 1 }),
  ]);

  await iterator.return?.();
});

it("poke polls now", async ({ pollers }) => {
  const load = vi.fn<Load>(async () => Promise.resolve({ count: 1 }));
  const other = vi.fn<Load>(async () => Promise.resolve({ count: 1 }));
  const overview = vi.fn<Load>(async () => Promise.resolve({ count: 1 }));

  const iterators = [
    pollers.subscribe("key", "q", load),
    pollers.subscribe("other", "other-queue", other),
    pollers.subscribe("overview", null, overview),
  ];

  await vi.advanceTimersByTimeAsync(0);

  pollers.poke("q");

  expect(load).toHaveBeenCalledTimes(2);
  expect(overview).toHaveBeenCalledTimes(2);
  expect(other).toHaveBeenCalledOnce();

  for (const iterator of iterators) {
    await iterator.return?.();
  }
});

it("never runs a slow poll twice at once", async ({ pollers }) => {
  let release = Promise.withResolvers<{ count: number }>();
  const load = vi.fn<Load>(async () => release.promise);

  const iterator = pollers.subscribe("key", "q", load);
  const emissions = collect(iterator);

  pollers.poke("q");
  pollers.poke("q");

  await vi.advanceTimersByTimeAsync(INTERVAL_MS * 3);

  expect(load).toHaveBeenCalledOnce();

  const first = release;

  release = Promise.withResolvers();

  first.resolve({ count: 1 });

  await vi.advanceTimersByTimeAsync(0);

  // A poke during a poll may have missed the change, so it polls once more straight away.
  expect(load).toHaveBeenCalledTimes(2);
  expect(emissions).toStrictEqual([snapshot({ count: 1 })]);

  release.resolve({ count: 2 });

  await vi.advanceTimersByTimeAsync(0);

  expect(emissions).toStrictEqual([
    snapshot({ count: 1 }),
    snapshot({ count: 2 }),
  ]);

  await iterator.return?.();
});

it("reads the interval each time it schedules a poll", async () => {
  vi.useFakeTimers();

  try {
    let intervalMs = 1000;
    const pollers = new LivePollers({ intervalMs: () => intervalMs });
    const load = vi.fn<Load>(async () => Promise.resolve({ count: 1 }));

    const iterator = pollers.subscribe("key", null, load);

    await vi.advanceTimersByTimeAsync(0);

    intervalMs = 5000;

    await vi.advanceTimersByTimeAsync(1000);

    expect(load).toHaveBeenCalledTimes(2);

    await vi.advanceTimersByTimeAsync(4999);

    expect(load).toHaveBeenCalledTimes(2);

    await vi.advanceTimersByTimeAsync(1);

    expect(load).toHaveBeenCalledTimes(3);

    await iterator.return?.();
  } finally {
    vi.useRealTimers();
  }
});

it("reports each outage once to onUnavailable", async () => {
  vi.useFakeTimers();

  try {
    const onUnavailable = vi.fn<(key: string, error: unknown) => void>();
    const pollers = new LivePollers({
      intervalMs: () => INTERVAL_MS,
      onUnavailable,
    });
    const firstError = new Error("Connection is closed.");
    const secondError = new Error("Connection refused");
    const load = vi
      .fn<Load>()
      .mockRejectedValueOnce(firstError)
      .mockRejectedValueOnce(firstError)
      .mockResolvedValueOnce({ count: 1 })
      .mockRejectedValueOnce(secondError)
      .mockResolvedValue({ count: 1 });

    const iterator = pollers.subscribe("key", null, load);

    await vi.advanceTimersByTimeAsync(INTERVAL_MS * 4);

    expect(load).toHaveBeenCalledTimes(5);
    expect(onUnavailable.mock.calls).toStrictEqual([
      ["key", firstError],
      ["key", secondError],
    ]);

    await iterator.return?.();
  } finally {
    vi.useRealTimers();
  }
});
