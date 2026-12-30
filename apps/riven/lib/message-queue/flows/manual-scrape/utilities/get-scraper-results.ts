import { MediaItemScrapeRequestedResponse } from "@repo/util-plugin-sdk/schemas/events/media-item.scrape-requested.event";

import assert from "node:assert";

import { flow } from "#message-queue/flows/producer.ts";
import { extractPluginNameFromJobId } from "#message-queue/utilities/extract-plugin-name-from-job-id.ts";

import type { ScraperOutcome } from "#message-queue/flows/manual-scrape/manual-scrape.schema.ts";
import type { Job } from "bullmq";

/**
 * Reads the outcome of each scraper plugin job in a manual scrape's flow.
 *
 * The plugin jobs are children of the parse job, which merges their results and drops the plugin names,
 * so they're read from the flow tree instead.
 *
 * @returns Each scraper's outcome, and the scrapers that found each info hash (keyed in lower case)
 */
export async function getScraperResults({
  id,
  queueName,
}: Pick<Job, "id" | "queueName">) {
  assert.ok(id, "A manual scrape job must have an ID");

  const { children = [] } = await flow.getFlow({ id, queueName });

  const outcomes: ScraperOutcome[] = [];
  const foundBy = new Map<string, string[]>();

  for (const { job } of children.flatMap((child) => child.children ?? [])) {
    const plugin = extractPluginNameFromJobId(job.queueName);
    const response = MediaItemScrapeRequestedResponse.safeParse(
      job.returnvalue,
    );

    if (!response.success) {
      outcomes.push({
        plugin,
        succeeded: false,
        streamCount: 0,
        error: job.failedReason || "The scraper didn't return any results",
      });

      continue;
    }

    const infoHashes = Object.keys(response.data.results);

    outcomes.push({
      plugin,
      succeeded: true,
      streamCount: infoHashes.length,
      error: null,
    });

    for (const infoHash of infoHashes) {
      const key = infoHash.toLowerCase();

      foundBy.set(key, [...(foundBy.get(key) ?? []), plugin]);
    }
  }

  return {
    outcomes: outcomes.toSorted((a, b) => a.plugin.localeCompare(b.plugin)),
    foundBy,
  };
}
