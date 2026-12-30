import chalk from "chalk";

import { getRankingEngine } from "#ranking/ranking-engine.ts";
import { logger } from "#utilities/logger/logger.ts";
import { coreEnvironment } from "#utilities/settings.ts";

import { rankStreamsProcessorSchema } from "./rank-streams.schema.ts";
import { rankStreams } from "./utilities/rank-streams.ts";

import type { StreamToRank } from "./utilities/rank-streams.ts";

export const rankStreamsProcessor = rankStreamsProcessorSchema.implementAsync(
  async (
    { job },
    {
      services: {
        mediaItemService,
        downloaderService,
        rankingProfileService,
        settingsService,
      },
    },
  ) => {
    // Store a snapshot of the ranking engine for
    // the whole job to allow for consistent ranking
    // even if the ranking config changes mid-invocation.
    const rtn = await getRankingEngine({
      rankingProfileService,
      settingsService,
      environment: coreEnvironment,
    });

    const streams = await downloaderService.findMatchingStreams(
      Object.keys(job.data.streams),
    );

    if (streams.length === 0) {
      return [];
    }

    const item = await mediaItemService.getMediaItemById(job.data.id);

    const streamsToRank: StreamToRank[] = [];

    for (const [infoHash, rawTitle] of Object.entries(job.data.streams)) {
      const stream = streams.find(
        (candidate) => candidate.infoHash === infoHash,
      );

      if (!stream) {
        logger.error(
          `Failed to rank torrent ${rawTitle} (${infoHash}) for ${item.fullTitle}: no stream found for hash ${chalk.bold(infoHash)}`,
        );

        continue;
      }

      streamsToRank.push({ infoHash, rawTitle, parsedData: stream.parsedData });
    }

    return rankStreams({ rtn, item, streams: streamsToRank });
  },
);
