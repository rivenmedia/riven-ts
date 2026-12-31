import { expect, vi } from "vitest";

import { it as baseIt } from "#__tests__/test-context.ts";
import * as runSingleJobModule from "#message-queue/utilities/run-single-job.ts";

import * as enqueueManualScrapeModule from "./enqueue-manual-scrape.ts";
import { runManualScrape } from "./run-manual-scrape.ts";

import type { ManualScrapeResult } from "./manual-scrape.schema.ts";

const it = baseIt
  .extend("spyOnEnqueueManualScrape", () =>
    vi
      .spyOn(enqueueManualScrapeModule, "enqueueManualScrape")
      .mockResolvedValue({ job: {} } as never),
  )
  .extend(
    "result",
    ({ indexedMovieContext: { indexedMovie } }): ManualScrapeResult => ({
      mediaItemId: indexedMovie.id,
      scrapedAt: "2026-12-30T12:00:00.000Z",
      expiresAt: "2026-12-30T12:30:00.000Z",
      scrapers: [],
      isCacheChecked: true,
      showCachedOnlyByDefault: true,
      streams: [],
    }),
  );

it("shares a scrape that's already running for the item", async ({
  indexedMovieContext: { indexedMovie },
  result,
  spyOnEnqueueManualScrape,
}) => {
  const { promise, resolve } = Promise.withResolvers<ManualScrapeResult>();

  vi.spyOn(runSingleJobModule, "runSingleJob").mockReturnValue(promise);

  const firstScrape = runManualScrape({ item: indexedMovie, subscribers: [] });
  const secondScrape = runManualScrape({ item: indexedMovie, subscribers: [] });

  resolve(result);

  await expect(firstScrape).resolves.toStrictEqual(result);
  await expect(secondScrape).resolves.toStrictEqual(result);

  expect(spyOnEnqueueManualScrape).toHaveBeenCalledOnce();
});

it("starts a new scrape once the previous one has finished", async ({
  indexedMovieContext: { indexedMovie },
  result,
  spyOnEnqueueManualScrape,
}) => {
  vi.spyOn(runSingleJobModule, "runSingleJob").mockResolvedValue(result);

  await runManualScrape({ item: indexedMovie, subscribers: [] });
  await runManualScrape({ item: indexedMovie, subscribers: [] });

  expect(spyOnEnqueueManualScrape).toHaveBeenCalledTimes(2);
});
