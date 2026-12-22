import { Episode, Season, Show } from "@repo/util-plugin-sdk/dto/entities";

import { clearProcessingJobs } from "#message-queue/flows/process-item-request/utilities/clear-processing-jobs.ts";
import { queueRegistry } from "#message-queue/utilities/queue-registry.ts";

import type { MediaItem } from "@repo/util-plugin-sdk/dto/entities";

/**
 * Lists the ancestors and descendants of an item, whose state can change when the item is processed.
 */
async function getRelatedItems(item: MediaItem): Promise<MediaItem[]> {
  if (item instanceof Episode) {
    return [await item.season.loadOrFail(), await item.getShow()];
  }

  if (item instanceof Season) {
    return [await item.getShow(), ...(await item.episodes.loadItems())];
  }

  if (item instanceof Show) {
    const seasons = await item.seasons.loadItems();
    const episodes = await item.episodes.loadItems();

    return [...seasons, ...episodes];
  }

  return [];
}

async function isBeingProcessed(item: MediaItem) {
  const queue = queueRegistry.get("process-media-item");
  const jobId = await queue?.getDeduplicationJobId(
    `process-${item.type}-${item.id}`,
  );
  const job = jobId && (await queue?.getJob(jobId));

  return job ? job.isActive() : false;
}

/**
 * Clears the processing jobs of items that were completed by the processing of a related item,
 * e.g. a season that is waiting to be scraped again while its last episode gets downloaded.
 *
 * A job that is running at this moment is left alone, as it may be reporting its own completion.
 */
export async function clearCompletedItemJobs(processedItem: MediaItem) {
  const relatedItems = await getRelatedItems(processedItem);
  const staleItems: MediaItem[] = [];

  for (const item of relatedItems) {
    if (item.state === "completed" && !(await isBeingProcessed(item))) {
      staleItems.push(item);
    }
  }

  await clearProcessingJobs(staleItems);
}
