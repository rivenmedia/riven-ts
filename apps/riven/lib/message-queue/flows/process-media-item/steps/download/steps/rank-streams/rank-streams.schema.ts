import { Torrent } from "@repo/util-plugin-sdk/schemas/torrents/torrent";
import { UUID } from "@repo/util-plugin-sdk/schemas/utilities/uuid.schema";
import { atLeastOnePropertyRequired } from "@repo/util-plugin-sdk/validation";

import z from "zod";

import { createFlowJobBuilder } from "#message-queue/utilities/create-flow-job-builder.ts";
import { createFlowSchema } from "#message-queue/utilities/create-flow-schema.ts";
import { JobContext } from "#message-queue/utilities/job-context.ts";

import type { RankedResult } from "@repo/util-rank-torrent-name";

export const RankStreamsFlow = createFlowSchema("download-item.rank-streams", {
  context: JobContext.required({ mediaItemId: true }),
  children: Torrent,
  input: z.object({
    id: UUID,
    streams: z
      .record(z.hash("sha1"), z.string())
      .refine((val) => atLeastOnePropertyRequired(val), {
        message: "At least one stream must be provided",
      }),
  }),
  output: z.custom<RankedResult[]>(),
});

export type RankStreamsFlow = z.infer<typeof RankStreamsFlow>;

export const rankStreamsProcessorSchema = RankStreamsFlow.shape.processor;

export const createRankStreamsJob = createFlowJobBuilder(RankStreamsFlow);
