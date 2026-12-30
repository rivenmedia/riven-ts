import { MediaItemType } from "@repo/util-plugin-sdk/dto/enums/media-item-type.enum";
import { UUID } from "@repo/util-plugin-sdk/schemas/utilities/uuid.schema";

import z from "zod";

import { createFlowJobBuilder } from "#message-queue/utilities/create-flow-job-builder.ts";
import { createFlowSchema } from "#message-queue/utilities/create-flow-schema.ts";
import { JobContext } from "#message-queue/utilities/job-context.ts";

export const ProcessMediaItemFlow = createFlowSchema("process-media-item", {
  context: JobContext.required({ mediaItemId: true }),
  input: z.object({
    step: z.enum([
      "scrape",
      "validate-scrape",
      "download",
      "validate-download",
      "complete",
    ]),
    mediaItem: z.object({
      id: UUID,
      type: MediaItemType,
      fullTitle: z.string(),
    }),
    isRootItem: z.boolean().default(true),
    /**
     * A stream the user selected for Riven to download, instead of the best ranked stream.
     */
    pinnedInfoHash: z.hash("sha1").optional(),
  }),
});

export type ProcessMediaItemFlow = z.infer<typeof ProcessMediaItemFlow>;

export const processMediaItemProcessorSchema =
  ProcessMediaItemFlow.shape.processor;

export const createProcessMediaItemJob =
  createFlowJobBuilder(ProcessMediaItemFlow);
