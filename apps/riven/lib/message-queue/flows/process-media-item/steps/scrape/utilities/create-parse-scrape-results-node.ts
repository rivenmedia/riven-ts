import { MediaItemScrapeRequestedEvent } from "@repo/util-plugin-sdk/schemas/events/media-item.scrape-requested.event";

import { createParseScrapeResultsJob } from "#message-queue/sandboxed-jobs/jobs/parse-scrape-results/parse-scrape-results.schema.ts";
import { createPluginFlowJob } from "#message-queue/utilities/create-flow-plugin-job.ts";

import type { RivenPlugin } from "@repo/util-plugin-sdk";
import type { FlowChildJob } from "bullmq";
import type { UUID } from "node:crypto";

export interface CreateParseScrapeResultsNodeInput {
  item: MediaItemScrapeRequestedEvent["item"];
  subscribers: RivenPlugin[];
  rivenContext: { mediaItemId: UUID };
  opts: NonNullable<FlowChildJob["opts"]>;
}

/**
 * Builds a job that parses and validates the results of a scrape job for each scraper plugin.
 */
export function createParseScrapeResultsNode({
  item,
  subscribers,
  rivenContext,
  opts,
}: CreateParseScrapeResultsNodeInput) {
  const childNodes = subscribers.map((plugin) =>
    createPluginFlowJob(
      MediaItemScrapeRequestedEvent,
      `Scrape ${item.fullTitle}`,
      plugin.name.description ?? "unknown",
      { item },
      { ignoreDependencyOnFailure: true },
      [],
      rivenContext,
    ),
  );

  return createParseScrapeResultsJob(
    "Parse scrape results",
    {
      id: item.id,
      title: item.fullTitle,
    },
    {
      children: childNodes,
      opts: {
        ...opts,
        rivenContext,
      },
    },
  );
}
