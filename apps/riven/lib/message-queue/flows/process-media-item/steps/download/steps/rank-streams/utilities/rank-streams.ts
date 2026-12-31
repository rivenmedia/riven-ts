import { ShowLikeMediaItem } from "@repo/util-plugin-sdk/dto/entities";
import { GarbageTorrentError } from "@repo/util-rank-torrent-name";

import { SkippedTorrentError } from "#message-queue/sandboxed-jobs/jobs/parse-scrape-results/utilities/validate-torrent.ts";
import { logger } from "#utilities/logger/logger.ts";
import { getRuntimeSettings } from "#utilities/runtime-settings.ts";

import { sortByRankAndResolution } from "./sort-by-rank-and-resolution.ts";

import type { MediaItem } from "@repo/util-plugin-sdk/dto/entities";
import type {
  ParsedData,
  RTN,
  RankedResult,
} from "@repo/util-rank-torrent-name";

export interface StreamToRank {
  infoHash: string;
  rawTitle: string;
  parsedData: ParsedData;
}

export interface RankStreamsInput {
  /**
   * A snapshot of the ranking engine, so every stream is ranked against the same config.
   */
  rtn: RTN;
  item: MediaItem;
  streams: Iterable<StreamToRank>;
}

/**
 * Ranks streams for a media item, dropping the ones Riven would never download.
 *
 * Shared by automatic processing and manual scraping, so both see the same streams in the same order.
 *
 * @returns The ranked streams, in the order Riven attempts to download them
 */
export async function rankStreams({ rtn, item, streams }: RankStreamsInput) {
  const { title: itemTitle, aliases } =
    item instanceof ShowLikeMediaItem ? await item.getShow() : item;

  const { dubbedAnimeOnly } = getRuntimeSettings().general.scraping;

  const rankedResults: RankedResult[] = [];

  for (const { infoHash, rawTitle, parsedData } of streams) {
    try {
      if (item.isAnime && dubbedAnimeOnly && !parsedData.dubbed) {
        throw new SkippedTorrentError(
          "Skipping non-dubbed anime torrent",
          itemTitle,
          rawTitle,
          infoHash,
        );
      }

      rankedResults.push(
        rtn.rankTorrent(rawTitle, infoHash, itemTitle, aliases ?? {}),
      );
    } catch (error) {
      if (
        error instanceof GarbageTorrentError ||
        error instanceof SkippedTorrentError
      ) {
        logger.silly(error.message);
      } else {
        logger.error(
          `Failed to rank torrent ${rawTitle} (${infoHash}) for ${itemTitle}:`,
          { err: error },
        );
      }
    }
  }

  return rtn.sortTorrents(rankedResults).toSorted(sortByRankAndResolution);
}
