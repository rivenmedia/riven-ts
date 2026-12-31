import { createParseScrapeResultsNode } from "#message-queue/flows/process-media-item/steps/scrape/utilities/create-parse-scrape-results-node.ts";
import { flow } from "#message-queue/flows/producer.ts";

import { createManualScrapeJob } from "./manual-scrape.schema.ts";

import type { RivenPlugin } from "@repo/util-plugin-sdk";
import type { MediaItemScrapeRequestedEvent } from "@repo/util-plugin-sdk/schemas/events/media-item.scrape-requested.event";

export interface EnqueueManualScrapeInput {
  item: MediaItemScrapeRequestedEvent["item"];
  subscribers: RivenPlugin[];
}

/**
 * Enqueues a scrape of the item by every scraper plugin, whose results are ranked but not stored.
 */
export async function enqueueManualScrape({
  item,
  subscribers,
}: EnqueueManualScrapeInput) {
  const rivenContext = { mediaItemId: item.id };

  const node = createManualScrapeJob(
    `Manual scrape: ${item.fullTitle}`,
    { id: item.id },
    {
      children: [
        createParseScrapeResultsNode({
          item,
          subscribers,
          rivenContext,
          opts: { failParentOnFailure: true },
        }),
      ],
      opts: {
        rivenContext,
        attempts: 1,
      },
    },
  );

  return flow.add(node);
}
