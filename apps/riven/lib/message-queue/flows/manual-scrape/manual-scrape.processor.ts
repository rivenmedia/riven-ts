import { DateTime } from "luxon";

import { MANUAL_SCRAPE_RESULT_TTL } from "#database/services/manual-scrape/manual-scrape.service.ts";
import { rankStreams } from "#message-queue/flows/process-media-item/steps/download/steps/rank-streams/utilities/rank-streams.ts";
import { filterChildrenValues } from "#message-queue/utilities/filter-children-values.ts";
import { getRankingEngine } from "#ranking/ranking-engine.ts";
import { getRuntimeSettings } from "#utilities/runtime-settings.ts";
import { coreEnvironment } from "#utilities/settings.ts";

import { manualScrapeProcessorSchema } from "./manual-scrape.schema.ts";
import { getCachedStreams } from "./utilities/get-cached-streams.ts";
import { getScraperResults } from "./utilities/get-scraper-results.ts";

import type { StreamToRank } from "#message-queue/flows/process-media-item/steps/download/steps/rank-streams/utilities/rank-streams.ts";
import type { RankedStream } from "./manual-scrape.schema.ts";

interface Candidate extends StreamToRank {
  previouslyFound: boolean;
}

export const manualScrapeProcessor = manualScrapeProcessorSchema.implementAsync(
  async (
    { job },
    {
      services: {
        manualScrapeService,
        mediaItemService,
        rankingProfileService,
        settingsService,
      },
      plugins,
    },
  ) => {
    const [parseResult] = Object.values(
      filterChildrenValues(
        await job.getChildrenValues(),
        "scrape-item.parse-scrape-results",
      ),
    );

    const rtn = await getRankingEngine({
      rankingProfileService,
      settingsService,
      environment: coreEnvironment,
    });

    const item = await mediaItemService.getMediaItemById(job.data.id);

    // Streams from earlier scrapes are ranked too, as Riven still tries them if a scraper no longer returns them.
    const candidates = new Map<string, Candidate>();

    for (const { infoHash, parsedData } of await item.streams.loadItems()) {
      candidates.set(infoHash, {
        infoHash,
        rawTitle: parsedData.rawTitle,
        parsedData,
        previouslyFound: true,
      });
    }

    for (const [infoHash, parsedData] of Object.entries(
      parseResult?.results ?? {},
    )) {
      if (!candidates.has(infoHash)) {
        candidates.set(infoHash, {
          infoHash,
          rawTitle: parsedData.rawTitle,
          parsedData,
          previouslyFound: false,
        });
      }
    }

    const rankedResults = await rankStreams({
      rtn,
      item,
      streams: candidates.values(),
    });

    const [{ outcomes, foundBy }, blacklistedStreams, cachedStreams] =
      await Promise.all([
        getScraperResults(job),
        item.blacklistedStreams.loadItems(),
        getCachedStreams({
          infoHashes: rankedResults.map(({ hash }) => hash),
          plugins,
          rivenContext: { mediaItemId: item.id },
        }),
      ]);

    const activeInfoHash = item.activeStream?.unwrap().infoHash;

    const streams = rankedResults.flatMap<RankedStream>(({ hash, rank }) => {
      const candidate = candidates.get(hash);

      if (!candidate) {
        return [];
      }

      return {
        infoHash: hash,
        rawTitle: candidate.rawTitle,
        parsedData: candidate.parsedData,
        rank,
        isActive: hash === activeInfoHash,
        blacklistedOn: blacklistedStreams
          .filter(({ stream }) => stream.infoHash === hash)
          .map(({ plugin, provider }) => ({
            plugin,
            provider: provider ?? null,
          })),
        cachedOn: (cachedStreams.cachedOn.get(hash.toLowerCase()) ?? []).map(
          ({ plugin, provider }) => ({ plugin, provider }),
        ),
        foundBy: foundBy.get(hash.toLowerCase()) ?? [],
        previouslyFound: candidate.previouslyFound,
      };
    });

    const scrapedAt = DateTime.utc();

    await manualScrapeService.cacheResult(item.id, {
      streams: Object.fromEntries(
        streams.map(({ infoHash, rawTitle }) => [infoHash, rawTitle]),
      ),
    });

    return {
      mediaItemId: item.id,
      scrapedAt: scrapedAt.toISO(),
      expiresAt: scrapedAt.plus(MANUAL_SCRAPE_RESULT_TTL).toISO(),
      scrapers: outcomes,
      isCacheChecked: cachedStreams.isChecked,
      showCachedOnlyByDefault:
        getRuntimeSettings().general.scraping.manualScrapeShowCachedOnly,
      streams,
    };
  },
);
