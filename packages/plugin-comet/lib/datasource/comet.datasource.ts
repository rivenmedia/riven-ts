import { BaseDataSource, getEpisodeScrapeNumbers } from "@repo/util-plugin-sdk";
import {
  Episode,
  Movie,
  Season,
  Show,
} from "@repo/util-plugin-sdk/dto/entities";

import { CometScrapeResponse } from "../schemas/scrape-response.schema.ts";

import type { CometSettings } from "../comet-settings.schema.ts";
import type { ParamsFor, RateLimiterOptions } from "@repo/util-plugin-sdk";
import type { MediaItem } from "@repo/util-plugin-sdk/dto/entities";
import type { MediaItemScrapeRequestedEvent } from "@repo/util-plugin-sdk/schemas/events/media-item.scrape-requested.event";

interface CometScrapeConfig {
  identifier: string | null;
  scrapeType: "series" | "movie";
  imdbId: string;
}

class CometAPIError extends Error {
  public override name = "CometAPIError";
}

export class CometAPI extends BaseDataSource<CometSettings> {
  public override baseURL = this.settings.url;

  public override serviceName = "Comet";

  public override async validate() {
    try {
      // Implement your own validation logic here
      await this.get("validate");

      return true;
    } catch {
      return false;
    }
  }

  protected override rateLimiterOptions: RateLimiterOptions = {
    max: 150,
    duration: 60 * 1000,
  };

  public async scrape({
    item,
  }: ParamsFor<MediaItemScrapeRequestedEvent>): Promise<
    Record<string, string>
  > {
    try {
      if (!item.imdbId) {
        throw new CometAPIError("IMDB ID is required for Comet scraping");
      }

      const { identifier, imdbId, scrapeType } =
        await this.#getCometScrapeConfig(item);

      const response = await this.get<unknown>(
        `/stream/${scrapeType}/${imdbId}${identifier ?? ""}.json`,
      );

      const parsed = CometScrapeResponse.parse(response);

      if (parsed.streams.length === 0) {
        this.logger.info(
          `No streams found for item ${item.fullTitle} (IMDB: ${item.imdbId})`,
        );

        return {};
      }

      const torrents: Record<string, string> = {};

      for (const stream of parsed.streams) {
        if ("url" in stream) {
          // Skip the "[🔄] Comet" stream which is not an actual torrent result
          continue;
        }

        if (!stream.infoHash) {
          continue;
        }

        const title =
          stream.behaviorHints.filename ??
          // Comet prefixes description lines with emoji (e.g., "<emoji> Title"), strip it
          stream.description
            .split("\n")[0]
            ?.replace(/^\p{Extended_Pictographic}\uFE0F?/u, "")
            .trim();

        if (!title) {
          continue;
        }

        torrents[stream.infoHash] = title;
      }

      const torrentsCount = Object.keys(torrents).length;

      if (torrentsCount > 0) {
        this.logger.info(
          `Found ${torrentsCount.toString()} torrents from ${this.serviceName} for ${item.fullTitle} (IMDB: ${item.imdbId})`,
        );
      } else {
        this.logger.info(
          `No torrents found from ${this.serviceName} for ${item.fullTitle} (IMDB: ${item.imdbId})`,
        );
      }

      return torrents;
    } catch (error: unknown) {
      this.logger.error(
        `Failed to scrape ${item.fullTitle} (IMDB: ${item.imdbId ?? "N/A"})`,
        { err: error },
      );

      return {};
    }
  }

  /**
   * Gets the Comet scrape config for a given media item.
   *
   * @param item The media item to get the Comet scraper config for
   * @returns The Comet scrape config
   */
  async #getCometScrapeConfig(item: MediaItem): Promise<CometScrapeConfig> {
    if (!item.imdbId) {
      throw new CometAPIError("IMDB ID is required for Comet scrape config");
    }

    if (item instanceof Show) {
      return {
        identifier: null,
        imdbId: item.imdbId,
        scrapeType: "series",
      };
    }

    if (item instanceof Season) {
      return {
        identifier: `:${item.number.toString()}`,
        imdbId: item.imdbId,
        scrapeType: "series",
      };
    }

    if (item instanceof Episode) {
      const { seasonNumber, episodeNumber } =
        await getEpisodeScrapeNumbers(item);

      return {
        identifier: `:${seasonNumber.toString()}:${episodeNumber.toString()}`,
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

    throw new CometAPIError("Unsupported media item type for Comet identifier");
  }
}
