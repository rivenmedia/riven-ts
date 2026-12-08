import { MediaItemSubtitleRequestedResponse } from "@repo/util-plugin-sdk/schemas/events/media-item.subtitle-requested.event";
import { UUID } from "@repo/util-plugin-sdk/schemas/utilities/uuid.schema";

import z from "zod";

import { createFlowJobBuilder } from "#message-queue/utilities/create-flow-job-builder.ts";
import { createFlowSchema } from "#message-queue/utilities/create-flow-schema.ts";
import { JobContext } from "#message-queue/utilities/job-context.ts";

export const RequestSubtitlesFlow = createFlowSchema("request-subtitles", {
  context: JobContext.required({ mediaItemId: true }),
  children: MediaItemSubtitleRequestedResponse,
  input: z.object({
    mediaItem: z.object({
      id: UUID,
      fullTitle: z.string(),
    }),
  }),
  output: z.object({
    count: z.int().nonnegative(),
  }),
});

export type RequestSubtitlesFlow = z.infer<typeof RequestSubtitlesFlow>;

export const requestSubtitlesProcessorSchema =
  RequestSubtitlesFlow.shape.processor;

export const createRequestSubtitlesJob =
  createFlowJobBuilder(RequestSubtitlesFlow);
