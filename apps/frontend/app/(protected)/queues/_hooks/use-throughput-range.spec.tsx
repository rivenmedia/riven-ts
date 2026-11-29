import { ApolloClient, ApolloLink, InMemoryCache } from "@apollo/client";
import { ApolloProvider } from "@apollo/client/react";
import { act, renderHook } from "@testing-library/react";
import {
  usePathname,
  useRouter,
  useSearchParams,
  ReadonlyURLSearchParams,
} from "next/navigation";
import { Observable } from "rxjs";
import { expect, it, vi } from "vitest";

import { sampleThroughput } from "../_fixtures/throughput.fixture.ts";
import { useThroughputRange } from "./use-throughput-range.ts";

import type { ThroughputResult } from "../_types/job-queue.ts";
import type { AppRouterInstance } from "next/dist/shared/lib/app-router-context.shared-runtime";
import type { ReactNode } from "react";

// Spied, so each test can put the page at its own URL
vi.mock(import("next/navigation"), { spy: true });

/** Puts the page at `url`, and returns the router's `replace`. */
const navigateTo = (url: string) => {
  const { pathname, searchParams } = new URL(url, "https://riven.test");
  const replace = vi.fn<AppRouterInstance["replace"]>();
  const ignore = () => undefined;

  vi.mocked(usePathname).mockReturnValue(pathname);
  vi.mocked(useSearchParams).mockReturnValue(
    new ReadonlyURLSearchParams(searchParams),
  );
  vi.mocked(useRouter).mockReturnValue({
    back: ignore,
    forward: ignore,
    refresh: ignore,
    push: ignore,
    replace,
    prefetch: ignore,
    bfcacheId: "",
  });

  return replace;
};

const renderRange = (initial: ThroughputResult) => {
  // Never answers, as no test here waits for a refetch
  const client = new ApolloClient({
    cache: new InMemoryCache(),
    link: new ApolloLink(() => new Observable(() => undefined)),
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <ApolloProvider client={client}>{children}</ApolloProvider>
  );

  return renderHook(
    () => useThroughputRange({ initial, queueName: "q", paused: false }),
    { wrapper },
  );
};

it("uses Riven's range when it answered", () => {
  navigateTo("/queues/q?range=30d");

  const { result } = renderRange(sampleThroughput({ range: "14d" }));

  expect(result.current.rangeInUse).toBe("14d");
  expect(result.current.shownRange).toBe("14d");
});

it.for([
  ["/queues/q?range=7d", "7d"],
  ["/queues/q", "24h"],
  ["/queues/q?range=1y", "24h"],
] as const)(
  "uses the URL's range at %s while Riven's throughput is unavailable",
  ([url, expected]) => {
    navigateTo(url);

    const { result } = renderRange("unavailable");

    expect(result.current.throughput).toBe("unavailable");
    expect(result.current.rangeInUse).toBe(expected);
  },
);

it("replaces the URL with the new range, keeping the other params", () => {
  const replace = navigateTo("/queues/q?state=failed&page=2");
  const { result } = renderRange(sampleThroughput({ range: "24h" }));

  act(() => {
    result.current.changeRange("7d");
  });

  expect(replace).toHaveBeenCalledExactlyOnceWith(
    "/queues/q?state=failed&page=2&range=7d",
    { scroll: false },
  );
});
