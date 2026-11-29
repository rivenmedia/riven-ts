import { ApolloClient, ApolloLink, InMemoryCache } from "@apollo/client";
import { ApolloProvider } from "@apollo/client/react";
import { act, renderHook } from "@testing-library/react";
import { Observable } from "rxjs";
import { expect, it, onTestFinished, vi } from "vitest";

import { cacheOptions } from "#lib/graphql/cache-options.ts";
import { logger } from "#lib/logger.ts";
import { toQueueThroughputResult } from "#mocks/handlers/queues.handler.ts";

import { sampleThroughput } from "../_fixtures/throughput.fixture.ts";
import { useThroughput } from "./use-throughput.ts";

import type { ThroughputRange, ThroughputResult } from "../_types/job-queue.ts";
import type { ReactNode } from "react";

/** What Riven answers a throughput query with: data, GraphQL errors, or a network error. */
type Answer =
  | { kind: "data"; range: ThroughputRange }
  | { kind: "errors" }
  | { kind: "network-error" };

interface PendingRequest {
  variables: Record<string, unknown>;
  answer: (answer: Answer) => void;
}

/** An Apollo client whose queries wait for the test to answer them. */
const createThroughputHarness = () => {
  const requests: PendingRequest[] = [];
  const client = new ApolloClient({
    cache: new InMemoryCache(cacheOptions),
    link: new ApolloLink(
      ({ variables }) =>
        new Observable((observer) => {
          requests.push({
            variables,
            answer: (answer) => {
              if (answer.kind === "network-error") {
                observer.error(new Error("Failed to fetch"));

                return;
              }

              observer.next(
                answer.kind === "data"
                  ? {
                      data: {
                        queueThroughput: toQueueThroughputResult(
                          sampleThroughput({ range: answer.range }),
                        ),
                      },
                    }
                  : {
                      data: null,
                      errors: [
                        {
                          message: "Queue data is unavailable",
                          extensions: { code: "QUEUE_BACKEND_UNAVAILABLE" },
                        },
                      ],
                    },
              );
              observer.complete();
            },
          });
        }),
    ),
  });

  const wrapper = ({ children }: { children: ReactNode }) => (
    <ApolloProvider client={client}>{children}</ApolloProvider>
  );

  return {
    wrapper,
    get requestCount() {
      return requests.length;
    },
    variablesOf: (index: number) => requests[index]?.variables,
    /** Answers the request with the index. */
    answer: async (index: number, answer: Answer) => {
      await act(async () => {
        requests[index]?.answer(answer);

        // Lets Apollo hand the result on, on its real timers
        await new Promise((resolve) => {
          setTimeout(resolve, 0);
        });
      });
    },
  };
};

/** Fakes only the intervals, so Apollo's own timers still run. */
const fakeIntervals = () => {
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
  onTestFinished(() => {
    vi.useRealTimers();
  });
};

const advance = (milliseconds: number) => {
  act(() => {
    vi.advanceTimersByTime(milliseconds);
  });
};

interface HookProps {
  initial: ThroughputResult;
  range: ThroughputRange;
  paused: boolean;
}

const renderThroughput = (
  harness: ReturnType<typeof createThroughputHarness>,
  initialProps: HookProps,
) =>
  renderHook(
    (props: HookProps) => useThroughput({ ...props, queueName: "scrape-item" }),
    { wrapper: harness.wrapper, initialProps },
  );

it("shows the server's result first", () => {
  const harness = createThroughputHarness();
  const initial = sampleThroughput({ range: "24h" });
  const { result } = renderThroughput(harness, {
    initial,
    range: "24h",
    paused: false,
  });

  expect(result.current).toBe(initial);
  expect(harness.requestCount).toBe(0);
});

it("refetches every 60 seconds", async () => {
  fakeIntervals();

  const harness = createThroughputHarness();
  const { result } = renderThroughput(harness, {
    initial: sampleThroughput({ range: "7d" }),
    range: "7d",
    paused: false,
  });

  advance(59_999);

  expect(harness.requestCount).toBe(0);

  advance(1);

  expect(harness.requestCount).toBe(1);
  expect(harness.variablesOf(0)).toStrictEqual({
    queueName: "scrape-item",
    range: "ONE_WEEK",
  });

  await harness.answer(0, { kind: "data", range: "1h" });

  expect(result.current).toStrictEqual(sampleThroughput({ range: "1h" }));

  advance(60_000);

  expect(harness.requestCount).toBe(2);
});

it("doesn't refetch while paused", () => {
  fakeIntervals();

  const harness = createThroughputHarness();

  renderThroughput(harness, {
    initial: sampleThroughput({ range: "24h" }),
    range: "24h",
    paused: true,
  });

  advance(180_000);

  expect(harness.requestCount).toBe(0);
});

it("refetches once when updates resume", async () => {
  fakeIntervals();

  const harness = createThroughputHarness();
  const initial = sampleThroughput({ range: "24h" });
  const { result, rerender } = renderThroughput(harness, {
    initial,
    range: "24h",
    paused: false,
  });

  rerender({ initial, range: "24h", paused: true });
  advance(120_000);

  expect(harness.requestCount).toBe(0);

  rerender({ initial, range: "24h", paused: false });

  expect(harness.requestCount).toBe(1);

  await harness.answer(0, { kind: "data", range: "1h" });

  expect(result.current).toStrictEqual(sampleThroughput({ range: "1h" }));

  advance(59_999);

  expect(harness.requestCount).toBe(1);

  advance(1);

  expect(harness.requestCount).toBe(2);
});

it("starts again from a new initial result", async () => {
  fakeIntervals();

  const harness = createThroughputHarness();
  const { result, rerender } = renderThroughput(harness, {
    initial: sampleThroughput({ range: "24h" }),
    range: "24h",
    paused: false,
  });

  advance(60_000);

  // The range changes while this refetch is still on its way
  expect(harness.requestCount).toBe(1);

  const changed = sampleThroughput({ range: "7d" });

  rerender({ initial: changed, range: "7d", paused: false });

  await harness.answer(0, { kind: "data", range: "24h" });

  expect(result.current).toBe(changed);

  advance(59_999);

  expect(harness.requestCount).toBe(1);

  advance(1);

  expect(harness.requestCount).toBe(2);
  expect(harness.variablesOf(1)).toStrictEqual({
    queueName: "scrape-item",
    range: "ONE_WEEK",
  });
});

it("shows unavailable when a refetch fails, and the data again once one succeeds", async () => {
  fakeIntervals();

  const logError = vi.spyOn(logger, "error").mockReturnValue(undefined);

  const harness = createThroughputHarness();
  const { result } = renderThroughput(harness, {
    initial: sampleThroughput({ range: "24h" }),
    range: "24h",
    paused: false,
  });

  advance(60_000);

  await harness.answer(0, { kind: "errors" });

  expect(result.current).toBe("unavailable");
  expect(logError).toHaveBeenCalledOnce();

  advance(60_000);

  await harness.answer(1, { kind: "data", range: "24h" });

  expect(result.current).toStrictEqual(sampleThroughput({ range: "24h" }));

  advance(60_000);

  await harness.answer(2, { kind: "network-error" });

  expect(result.current).toBe("unavailable");
});

it("shows unavailable when the server fails again for a new range", async () => {
  fakeIntervals();

  const harness = createThroughputHarness();
  const { result, rerender } = renderThroughput(harness, {
    initial: "unavailable",
    range: "24h",
    paused: false,
  });

  advance(60_000);

  await harness.answer(0, { kind: "data", range: "24h" });

  expect(result.current).toStrictEqual(sampleThroughput({ range: "24h" }));

  rerender({ initial: "unavailable", range: "7d", paused: false });

  expect(result.current).toBe("unavailable");
});
