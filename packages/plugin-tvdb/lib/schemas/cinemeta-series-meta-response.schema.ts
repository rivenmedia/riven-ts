import z from "zod";

export const CinemetaSeriesMetaResponse = z.object({
  meta: z
    .object({
      videos: z.array(z.unknown()).default([]),
    })
    .nullish(),
});

export type CinemetaSeriesMetaResponse = z.infer<
  typeof CinemetaSeriesMetaResponse
>;

export const CinemetaVideo = z
  .object({
    season: z.int().nonnegative(),
    episode: z.int().positive(),
    tvdb_id: z.int().positive(),
  })
  .transform((video) => ({
    seasonNumber: video.season,
    episodeNumber: video.episode,
    tvdbId: video.tvdb_id,
  }));

export type CinemetaVideo = z.infer<typeof CinemetaVideo>;
