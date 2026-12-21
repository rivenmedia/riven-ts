import { Episode, Movie, Season, Show } from "../dto/entities/index.ts";

import type { MediaItem } from "../dto/entities/index.ts";

function formatStremioIdentifier(seasonNumber: number, episodeNumber: number) {
  return `:${seasonNumber.toString()}:${episodeNumber.toString()}` as const;
}

/**
 * Gets the season and episode numbers to scrape an episode with.
 *
 * Scrapers that look episodes up by IMDb ID (Stremio addons, Torznab `imdbid` searches)
 * resolve them with IMDb's numbering, which can differ from the indexer's.
 *
 * @param episode The episode to get the scrape numbers for
 * @returns The IMDb numbering if it differs from the indexer's, otherwise the indexer's
 */
export async function getEpisodeScrapeNumbers(episode: Episode) {
  if (episode.imdbSeasonNumber != null && episode.imdbEpisodeNumber != null) {
    return {
      seasonNumber: episode.imdbSeasonNumber,
      episodeNumber: episode.imdbEpisodeNumber,
    };
  }

  return {
    seasonNumber: await episode.season.loadProperty("number"),
    episodeNumber: episode.number,
  };
}

interface StremioScrapeConfig {
  identifier: `:${string}:${string}` | null;
  scrapeType: "series" | "movie";
  imdbId: string;
}

/**
 * Gets the Stremio scrape config for a given media item.
 *
 * @param item The media item to get the Stremio scraper config for
 * @returns The Stremio scrape config
 */
export async function getStremioScrapeConfig(
  item: MediaItem,
): Promise<StremioScrapeConfig> {
  if (!item.imdbId) {
    throw new Error("IMDB ID is required for Stremio scrape config");
  }

  if (item instanceof Show) {
    return {
      identifier: formatStremioIdentifier(1, 1),
      imdbId: item.imdbId,
      scrapeType: "series",
    };
  }

  if (item instanceof Season) {
    return {
      identifier: formatStremioIdentifier(item.number, 1),
      imdbId: item.imdbId,
      scrapeType: "series",
    };
  }

  if (item instanceof Episode) {
    const { seasonNumber, episodeNumber } = await getEpisodeScrapeNumbers(item);

    return {
      identifier: formatStremioIdentifier(seasonNumber, episodeNumber),
      imdbId: item.imdbId,
      scrapeType: "series",
    };
  }

  if (item instanceof Movie) {
    return {
      identifier: null,
      imdbId: item.imdbId,
      scrapeType: "movie",
    };
  }

  throw new Error("Unsupported media item type for Stremio identifier");
}
