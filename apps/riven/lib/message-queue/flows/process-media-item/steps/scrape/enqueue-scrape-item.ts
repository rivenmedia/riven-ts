import { MediaItemScrapeRequestedEvent } from "@repo/util-plugin-sdk/schemas/events/media-item.scrape-requested.event";

import { flow } from "#message-queue/flows/producer.ts";
import { createParseScrapeResultsJob } from "#message-queue/sandboxed-jobs/jobs/parse-scrape-results/parse-scrape-results.schema.ts";
import { createPluginFlowJob } from "#message-queue/utilities/create-flow-plugin-job.ts";
import { getRuntimeSettings } from "#utilities/runtime-settings.ts";

import { createScrapeItemJob } from "./scrape-item.schema.ts";

import type { RivenPlugin } from "@repo/util-plugin-sdk";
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

  const node = createScrapeItemJob(
    `Scraping ${item.fullTitle}`,
    { id: item.id },
    {
      children: [
        createParseScrapeResultsJob(
          "Parse scrape results",
          {
            id: item.id,
            title: item.fullTitle,
          },
          {
            children: childNodes,
            opts: {
              ignoreDependencyOnFailure: true,
              rivenContext,
            },
          },
        ),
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
