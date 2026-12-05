import { toMerged } from "es-toolkit";

import { services } from "#database/database.ts";
import { flow } from "#message-queue/flows/producer.ts";

import { createPostProcessMediaItemJob } from "./post-process-media-item.schema.ts";

import type { PostProcessMediaItemFlow } from "./post-process-media-item.schema.ts";
import type { FlowJob } from "bullmq";
import type { UUID } from "node:crypto";
import type { PartialDeep } from "type-fest";

export interface EnqueuePostProcessMediaItemInput {
  id: UUID;
  step?: PostProcessMediaItemFlow["input"]["step"];
}

export async function enqueuePostProcessMediaItem(
  { id, step = "post-process" }: EnqueuePostProcessMediaItemInput,
  opts: FlowJob["opts"] = {},
) {
  const mediaItemsToProcess =
    await services.mediaItemService.getItemsToProcess(id);

  const rootNodes = mediaItemsToProcess.map((mediaItem) =>
    createPostProcessMediaItemJob(
      mediaItem.fullTitle,
      {
        step,
        mediaItem,
      },
      {
        opts: {
          ...toMerged<typeof opts, PartialDeep<NonNullable<FlowJob["opts"]>>>(
            opts,
            {
              deduplication: {
                id: `post-process-${mediaItem.type}-${mediaItem.id}`,
              },
            },
          ),
          rivenContext: { mediaItemId: mediaItem.id },
        },
      },
    ),
  );

  return flow.addBulk(rootNodes);
}
