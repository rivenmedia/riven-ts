import { BaseDataSource } from "@repo/util-plugin-sdk";

import {
  CinemetaSeriesMetaResponse,
  CinemetaVideo,
} from "../schemas/cinemeta-series-meta-response.schema.ts";

import type { TvdbSettings } from "../tvdb-settings.schema.ts";
import type { RateLimiterOptions } from "@repo/util-plugin-sdk";

export interface CinemetaEpisodeNumbering {
  seasonNumber: number;
  episodeNumber: number;
}

export class CinemetaAPI extends BaseDataSource<TvdbSettings> {
  public override baseURL = "https://v3-cinemeta.strem.io";

  public override serviceName = "Tvdb - Cinemeta";

  protected override rateLimiterOptions: RateLimiterOptions = {
    duration: 10_000,
    max: 20,
  };

  /**
   * Gets the IMDb season and episode numbers of a series' episodes, keyed by TVDB episode ID.
   *
   * Stremio addons (Torrentio, Comet) and StremThru's Torznab endpoint resolve episodes
   * with this numbering, which can differ from TVDB's official order, e.g. when TVDB
   * files an episode in a regular season but IMDb files it as a special.
   *
   * Videos without a TVDB ID are skipped, and so are TVDB IDs that map to more than
   * one IMDb position, as that mapping is ambiguous.
   *
   * @param imdbId The IMDb ID of the series
   * @returns The numbering keyed by TVDB episode ID, or null if the lookup failed
   */
  public async getEpisodeNumberingByTvdbId(
    imdbId: string,
  ): Promise<Map<number, CinemetaEpisodeNumbering> | null> {
    const videos = await this.#getSeriesVideos(imdbId);

    if (!videos) {
      return null;
    }

    const numbering = new Map<number, CinemetaEpisodeNumbering>();
    const ambiguousIds = new Set<number>();

    for (const rawVideo of videos) {
      const parsed = CinemetaVideo.safeParse(rawVideo);

      if (!parsed.success || ambiguousIds.has(parsed.data.tvdbId)) {
        continue;
      }

      const { tvdbId, seasonNumber, episodeNumber } = parsed.data;
      const existing = numbering.get(tvdbId);

      if (
        existing &&
        (existing.seasonNumber !== seasonNumber ||
          existing.episodeNumber !== episodeNumber)
      ) {
        numbering.delete(tvdbId);
        ambiguousIds.add(tvdbId);

        continue;
      }

      numbering.set(tvdbId, { seasonNumber, episodeNumber });
    }

    return numbering;
  }

  async #getSeriesVideos(imdbId: string) {
    try {
      const response = await this.get<unknown>(`meta/series/${imdbId}.json`);

      return CinemetaSeriesMetaResponse.parse(response).meta?.videos ?? [];
    } catch (error) {
      this.logger.warn(
        `Failed to retrieve episode numbering from Cinemeta for IMDb ID ${imdbId}`,
        { err: error },
      );

      return null;
    }
  }

  public override validate() {
    return true;
  }
}
