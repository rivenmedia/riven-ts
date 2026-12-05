import { MediaItemType } from "@repo/util-plugin-sdk/dto/enums/media-item-type.enum";
import { UUID } from "@repo/util-plugin-sdk/schemas/utilities/uuid.schema";

import z from "zod";

import { createFlowJobBuilder } from "#message-queue/utilities/create-flow-job-builder.ts";
import { createFlowSchema } from "#message-queue/utilities/create-flow-schema.ts";
import { JobContext } from "#message-queue/utilities/job-context.ts";

export const PostProcessMediaItemFlow = createFlowSchema(
  "post-process-media-item",
  {
    context: JobContext.required({ mediaItemId: true }),
    input: z.object({
      step: z.enum(["post-process", "validate-post-process", "complete"]),
      mediaItem: z.object({
        id: UUID,
        type: MediaItemType,
        fullTitle: z.string(),
      }),
    }),
  },
);

export type PostProcessMediaItemFlow = z.infer<typeof PostProcessMediaItemFlow>;

export const postProcessMediaItemProcessorSchema =
  PostProcessMediaItemFlow.shape.processor;

export const createPostProcessMediaItemJob = createFlowJobBuilder(
  PostProcessMediaItemFlow,
);
