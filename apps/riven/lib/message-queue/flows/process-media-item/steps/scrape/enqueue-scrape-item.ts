import { flow } from "#message-queue/flows/producer.ts";
import { getRuntimeSettings } from "#utilities/runtime-settings.ts";

import { createScrapeItemJob } from "./scrape-item.schema.ts";
import { createParseScrapeResultsNode } from "./utilities/create-parse-scrape-results-node.ts";

import type { RivenPlugin } from "@repo/util-plugin-sdk";
import type { MediaItemScrapeRequestedEvent } from "@repo/util-plugin-sdk/schemas/events/media-item.scrape-requested.event";
import type { ParentOptions } from "bullmq";

export interface EnqueueScrapeItemInput {
  item: MediaItemScrapeRequestedEvent["item"];
  subscribers: RivenPlugin[];
  parent: ParentOptions;
  isRootItem: boolean;
}

export async function enqueueScrapeItem({
  item,
  subscribers,
  parent,
  isRootItem,
}: EnqueueScrapeItemInput) {
  const attempts = isRootItem
    ? getRuntimeSettings().general.scraping.maximumFailedAttempts -
      item.failedScrapeAttempts
    : 1;

  if (attempts <= 0) {
    return null;
  }

  const rivenContext = { mediaItemId: item.id };

  const node = createScrapeItemJob(
    `Scraping ${item.fullTitle}`,
    { id: item.id },
    {
      children: [
        createParseScrapeResultsNode({
          item,
          subscribers,
          rivenContext,
          opts: { ignoreDependencyOnFailure: true },
        }),
      ],
      opts: {
        parent,
        continueParentOnFailure: true,
        rivenContext,
        attempts,
        backoff: {
          type: "custom",
        },
      },
    },
  );

  return flow.add(node);
}
