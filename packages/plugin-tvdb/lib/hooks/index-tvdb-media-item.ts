import { CinemetaAPI } from "../datasource/cinemeta.datasource.ts";
import { TvdbAPI } from "../datasource/tvdb.datasource.ts";
import { TvMazeAPI } from "../datasource/tvmaze.datasource.ts";
import {
  getSeriesImdbId,
  transformSeries,
} from "../transformers/transform-series.ts";

import type { MediaItemIndexRequestedShowEventHandler } from "@repo/util-plugin-sdk/schemas/events/media-item.index.requested.event";
import type z from "zod";

export const indexTVDBMediaItem: z.infer<
  typeof MediaItemIndexRequestedShowEventHandler
> = async ({ dataSources, event }) => {
  if (event.item.tvdbId) {
    const api = dataSources.get(TvdbAPI);
    const tvMazeApi = dataSources.get(TvMazeAPI);
    const cinemetaApi = dataSources.get(CinemetaAPI);

    const series = await api.getSeries(event.item.tvdbId);
    const episodes = await api.getAllEpisodesInOfficialOrder(event.item.tvdbId);

    const imdbId = getSeriesImdbId(event.item, series);

    const [timezone, imdbNumbering] = await Promise.all([
      tvMazeApi.getShowTimezone(event.item.tvdbId),
      imdbId ? cinemetaApi.getEpisodeNumberingByTvdbId(imdbId) : null,
    ]);

    return {
      item: transformSeries(
        event.item,
        series,
        episodes,
        timezone,
        imdbNumbering,
      ),
    };
  } else if (event.item.imdbId) {
    // TODO: Implement IMDb-only indexing logic
    return null;
  }

  return null;
};
