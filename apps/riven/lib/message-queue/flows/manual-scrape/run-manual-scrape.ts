import { Duration } from "luxon";
import { setTimeout } from "node:timers/promises";

import { runSingleJob } from "#message-queue/utilities/run-single-job.ts";

import { enqueueManualScrape } from "./enqueue-manual-scrape.ts";
import { ManualScrapeResult } from "./manual-scrape.schema.ts";

import type { EnqueueManualScrapeInput } from "./enqueue-manual-scrape.ts";
import type { UUID } from "node:crypto";

/**
 * How long a caller waits for a manual scrape. The scrape carries on after this, and still caches its results.
 */
export const MANUAL_SCRAPE_TIMEOUT = Duration.fromObject({ seconds: 60 });

export class ManualScrapeTimeoutError extends Error {
  public constructor(title: string) {
    super(
      `Scraping ${title} took longer than ${MANUAL_SCRAPE_TIMEOUT.toHuman()}. Try again in a moment.`,
    );

    this.name = "ManualScrapeTimeoutError";
  }
}

const inFlightScrapes = new Map<UUID, Promise<ManualScrapeResult>>();

async function scrape(input: EnqueueManualScrapeInput) {
  const { job } = await enqueueManualScrape(input);
  const abortController = new AbortController();
  const timeoutMs = MANUAL_SCRAPE_TIMEOUT.as("milliseconds");

  try {
    const result: unknown = await Promise.race([
      // The job's own timeout is longer, so that this function's timeout error wins.
      runSingleJob(job, timeoutMs * 2),
      setTimeout(timeoutMs, null, { signal: abortController.signal }).then(
        () => {
          throw new ManualScrapeTimeoutError(input.item.fullTitle);
        },
      ),
    ]);

    return ManualScrapeResult.parse(result);
  } finally {
    abortController.abort();
  }
}

/**
 * Scrapes an item with every scraper plugin and waits for its ranked streams.
 *
 * A scrape that's already running for the item is shared rather than started again,
 * so a double submit doesn't spend the scrapers' rate limits twice.
 *
 * @throws {ManualScrapeTimeoutError} If the scrape takes longer than {@link MANUAL_SCRAPE_TIMEOUT}
 */
export async function runManualScrape(input: EnqueueManualScrapeInput) {
  const inFlightScrape = inFlightScrapes.get(input.item.id);

  if (inFlightScrape) {
    return inFlightScrape;
  }

  const pendingScrape = scrape(input).finally(() => {
    inFlightScrapes.delete(input.item.id);
  });

  inFlightScrapes.set(input.item.id, pendingScrape);

  return pendingScrape;
}
