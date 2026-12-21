import { HttpResponse, http } from "msw/http";
import { expect, vi } from "vitest";

import { it } from "../__tests__/tvdb.test-context.ts";
import { CinemetaAPI } from "./cinemeta.datasource.ts";

const META_URL = "https://v3-cinemeta.strem.io/meta/series/tt0182576.json";

it("returns the IMDb numbering keyed by TVDB episode ID", async ({
  dataSourceMap,
  server,
}) => {
  server.use(
    http.get(META_URL, () =>
      HttpResponse.json({
        meta: {
          videos: [
            { season: 24, episode: 15, tvdb_id: 11_830_000 },
            { season: 0, episode: 64, tvdb_id: 12_021_377 },
            { season: 0, episode: 65, tvdb_id: 12_114_474 },
          ],
        },
      }),
    ),
  );

  const numbering = await dataSourceMap
    .get(CinemetaAPI)
    .getEpisodeNumberingByTvdbId("tt0182576");

  expect(numbering).toStrictEqual(
    new Map([
      [11_830_000, { seasonNumber: 24, episodeNumber: 15 }],
      [12_021_377, { seasonNumber: 0, episodeNumber: 64 }],
      [12_114_474, { seasonNumber: 0, episodeNumber: 65 }],
    ]),
  );
});

it("skips videos without a TVDB ID or with invalid numbering", async ({
  dataSourceMap,
  server,
}) => {
  server.use(
    http.get(META_URL, () =>
      HttpResponse.json({
        meta: {
          videos: [
            { season: 1, episode: 1 },
            { season: 1, episode: 0, tvdb_id: 2 },
            { season: -1, episode: 1, tvdb_id: 3 },
            { season: 1, episode: 2, tvdb_id: 4 },
          ],
        },
      }),
    ),
  );

  const numbering = await dataSourceMap
    .get(CinemetaAPI)
    .getEpisodeNumberingByTvdbId("tt0182576");

  expect(numbering).toStrictEqual(
    new Map([[4, { seasonNumber: 1, episodeNumber: 2 }]]),
  );
});

it("skips TVDB IDs that map to more than one IMDb position", async ({
  dataSourceMap,
  server,
}) => {
  server.use(
    http.get(META_URL, () =>
      HttpResponse.json({
        meta: {
          videos: [
            { season: 1, episode: 1, tvdb_id: 1 },
            { season: 0, episode: 5, tvdb_id: 1 },
            { season: 1, episode: 1, tvdb_id: 1 },
            { season: 1, episode: 2, tvdb_id: 2 },
            { season: 1, episode: 2, tvdb_id: 2 },
          ],
        },
      }),
    ),
  );

  const numbering = await dataSourceMap
    .get(CinemetaAPI)
    .getEpisodeNumberingByTvdbId("tt0182576");

  expect(numbering).toStrictEqual(
    new Map([[2, { seasonNumber: 1, episodeNumber: 2 }]]),
  );
});

it("returns an empty map when Cinemeta does not know the series", async ({
  dataSourceMap,
  server,
}) => {
  server.use(http.get(META_URL, () => HttpResponse.json({})));

  await expect(
    dataSourceMap.get(CinemetaAPI).getEpisodeNumberingByTvdbId("tt0182576"),
  ).resolves.toStrictEqual(new Map());
});

it("logs and returns null when the lookup fails", async ({
  dataSourceMap,
  server,
}) => {
  const api = dataSourceMap.get(CinemetaAPI);
  const warn = vi.spyOn(api.logger, "warn");

  server.use(
    http.get(META_URL, () => HttpResponse.json(null, { status: 500 })),
  );

  await expect(
    api.getEpisodeNumberingByTvdbId("tt0182576"),
  ).resolves.toBeNull();

  expect(warn).toHaveBeenCalledWith(
    "Failed to retrieve episode numbering from Cinemeta for IMDb ID tt0182576",
    expect.objectContaining({ err: expect.any(Error) }),
  );
});
