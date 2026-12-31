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

/**
 * A downloader plugin, and one of its providers if it has any.
 */
const DownloaderProvider = z.object({
  plugin: z.string(),
  provider: z.string().nullable(),
});

export const RankedStream = z.object({
  infoHash: z.string(),
  rawTitle: z.string(),
  parsedData: z.custom<ParsedData>(),
  rank: z.number(),
  isActive: z.boolean(),
  blacklistedOn: z.array(DownloaderProvider),
  /**
   * The downloaders that have the stream cached. Riven only downloads cached streams, unless it attempts unknown downloads.
   */
  cachedOn: z.array(DownloaderProvider),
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
   * Whether at least one downloader's cache was checked. If not, `cachedOn` is empty for every stream.
   */
  isCacheChecked: z.boolean(),
  /**
   * Whether to show only the cached streams at first, from Riven's settings.
   */
  showCachedOnlyByDefault: z.boolean(),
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
