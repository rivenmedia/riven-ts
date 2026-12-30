import { UUID } from "@repo/util-plugin-sdk/schemas/utilities/uuid.schema";

import z from "zod";

import { ParseScrapeResultsSandboxedJob } from "#message-queue/sandboxed-jobs/jobs/parse-scrape-results/parse-scrape-results.schema.ts";
import { createFlowJobBuilder } from "#message-queue/utilities/create-flow-job-builder.ts";
import { createFlowSchema } from "#message-queue/utilities/create-flow-schema.ts";
import { JobContext } from "#message-queue/utilities/job-context.ts";

import type { ParsedData } from "@repo/util-rank-torrent-name";

export const ScraperOutcome = z.object({
  plugin: z.string(),
  succeeded: z.boolean(),
  streamCount: z.int().nonnegative(),
  error: z.string().nullable(),
});

export type ScraperOutcome = z.infer<typeof ScraperOutcome>;

export const BlacklistEntry = z.object({
  plugin: z.string(),
  provider: z.string().nullable(),
});

export const RankedStream = z.object({
  infoHash: z.string(),
  rawTitle: z.string(),
  parsedData: z.custom<ParsedData>(),
  rank: z.number(),
  isActive: z.boolean(),
  blacklistedOn: z.array(BlacklistEntry),
  foundBy: z.array(z.string()),
  previouslyFound: z.boolean(),
});

export type RankedStream = z.infer<typeof RankedStream>;

export const ManualScrapeResult = z.object({
  mediaItemId: UUID,
  scrapedAt: z.iso.datetime(),
  expiresAt: z.iso.datetime(),
  scrapers: z.array(ScraperOutcome),
  /**
   * The ranked streams, in the order Riven would attempt to download them.
   */
  streams: z.array(RankedStream),
});

export type ManualScrapeResult = z.infer<typeof ManualScrapeResult>;

export const ManualScrapeFlow = createFlowSchema("manual-scrape", {
  context: JobContext.required({ mediaItemId: true }),
  children: ParseScrapeResultsSandboxedJob.shape.output,
  input: z.object({
    id: UUID,
  }),
  output: ManualScrapeResult,
});

export type ManualScrapeFlow = z.infer<typeof ManualScrapeFlow>;

export const manualScrapeProcessorSchema = ManualScrapeFlow.shape.processor;

export const createManualScrapeJob = createFlowJobBuilder(ManualScrapeFlow);
