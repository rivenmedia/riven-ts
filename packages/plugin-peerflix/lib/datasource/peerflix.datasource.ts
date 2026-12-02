import { BaseDataSource, getStremioScrapeConfig } from "@repo/util-plugin-sdk";
import { z } from "@repo/util-plugin-sdk/validation";

import type { PeerflixSettings } from "../peerflix-settings.schema.ts";
import type { ParamsFor, RateLimiterOptions } from "@repo/util-plugin-sdk";
import type { MediaItemScrapeRequestedEvent } from "@repo/util-plugin-sdk/schemas/events/media-item.scrape-requested.event";

const PeerflixManifest = z.object({
  resources: z.array(z.object({ name: z.string() })),
});

const PeerflixScrapeResponse = z.object({
  streams: z.array(
    z.object({
      title: z.string().optional(),
      infoHash: z.hash("sha1").optional(),
      url: z.string().optional(),
    }),
  ),
});

class PeerflixAPIError extends Error {
  public override name = "PeerflixAPIError";
}

function toAddonBaseUrl(manifestUrl: string) {
  const url = manifestUrl.trim();

  if (url.endsWith("/manifest.json")) {
    return `${url.slice(0, -"/manifest.json".length)}/`;
  }

  return url.endsWith("/") ? url : `${url}/`;
}

export class PeerflixAPI extends BaseDataSource<PeerflixSettings> {
  public override baseURL = toAddonBaseUrl(this.settings.manifestUrl);

  public override serviceName = "Peerflix";

  protected override rateLimiterOptions: RateLimiterOptions = {
    max: 150,
    duration: 60 * 1000,
  };

  public override async validate() {
    try {
      const response = await this.get<unknown>("manifest.json");
      const manifest = PeerflixManifest.parse(response);

      return manifest.resources.some(({ name }) => name === "stream");
    } catch {
      return false;
    }
  }

  public async scrape({
    item,
  }: ParamsFor<MediaItemScrapeRequestedEvent>): Promise<
    Record<string, string>
  > {
    try {
      if (!item.imdbId) {
        throw new PeerflixAPIError("IMDB ID is required for Peerflix scraping");
      }

      const { identifier, imdbId, scrapeType } =
        await getStremioScrapeConfig(item);

      const response = await this.get<unknown>(
        `stream/${scrapeType}/${imdbId}${identifier ?? ""}.json`,
      );
      const parsed = PeerflixScrapeResponse.parse(response);

      if (parsed.streams.length === 0) {
        this.logger.info(
          `No streams found for item ${item.fullTitle} (IMDB: ${item.imdbId})`,
        );

        return {};
      }

      const torrents: Record<string, string> = {};

      for (const stream of parsed.streams) {
        if (stream.url) {
          continue;
        }

        if (!stream.infoHash) {
          continue;
        }

        const [rawTitle = ""] = (stream.title ?? "").split("\n");

        if (!rawTitle.trim()) {
          continue;
        }

        torrents[stream.infoHash] = rawTitle.trim();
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
}
