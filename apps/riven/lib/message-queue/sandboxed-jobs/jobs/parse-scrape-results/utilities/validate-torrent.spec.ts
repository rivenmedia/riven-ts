import { parse } from "@repo/util-rank-torrent-name/parser";

import { faker } from "@faker-js/faker";
import { expect } from "vitest";

import { it as baseIt } from "#__tests__/test-context.ts";

import { SkippedTorrentError, validateTorrent } from "./validate-torrent.ts";

const it = baseIt
  .extend("scrapeResults", {
    "1234567890123456789012345678901234567890": "Test Movie 2024 1080p WEB-DL",
    "2234567890123456789012345678901234567890": "Test Movie 2024 2160p WEB-DL",
    "3234567890123456789012345678901234567890": "Test Movie 2024 720p WEB-DL",

    // Show torrents
    "4234567890123456789012345678901234567890":
      "Test Show: The Complete Series (Season 1,2,3,4,5&6) E01-60",
    "5234567890123456789012345678901234567890":
      "Test Show: All Seasons (Season 1,2,3,4,5&6) E01-60",

    // Season torrents
    "6234567890123456789012345678901234567890":
      "Test Show 2024 1080p WEB-DL S01",
    "7234567890123456789012345678901234567890":
      "Test Show 2024 1080p WEB-DL S02",

    // Episode torrents
    "8234567890123456789012345678901234567890":
      "Test Show 2024 1080p WEB-DL S01E01",
    "9234567890123456789012345678901234567890":
      "Test Show 2024 1080p WEB-DL S01E02",
    "0234567890123456789012345678901234567890":
      "Test Show 2024 1080p WEB-DL S01E03",
  })
  .extend("infoHash", () => faker.git.commitSha());

it.beforeAll(({ gqlServer: _gqlServer }) => undefined);

it("does not throw for movie torrents if the item is a movie", async ({
  indexedMovieContext: { indexedMovie },
  infoHash,
}) => {
  const rawTitle = "Test Movie 2024 1080p WEB-DL";

  const parsedData = parse(rawTitle);

  await expect(
    validateTorrent(indexedMovie.id, parsedData, infoHash),
  ).resolves.not.toThrow();
});

it("does not throw for show torrents if the item is a show", async ({
  indexedShowContext: { indexedShow },
  infoHash,
}) => {
  const rawTitle = `${indexedShow.title}: The Complete Series (Season 1,2,3,4,5&6) E01-60`;

  const parsedData = parse(rawTitle);

  await expect(
    validateTorrent(indexedShow.id, parsedData, infoHash),
  ).resolves.not.toThrow();
});

it("does not throw for season torrents if the item is a season", async ({
  season,
  infoHash,
}) => {
  const rawTitle = `${season.title} ${season.year?.toString() ?? ""} 1080p WEB-DL S01 E01-10`;

  const parsedData = parse(rawTitle);

  await expect(
    validateTorrent(season.id, parsedData, infoHash),
  ).resolves.not.toThrow();
});

it("does not throw for episode torrents if the item is an episode", async ({
  episode,
  infoHash,
}) => {
  const rawTitle = `${episode.title} ${episode.year?.toString() ?? ""} 1080p WEB-DL S01E01`;
  const parsedData = parse(rawTitle);

  await expect(
    validateTorrent(episode.id, parsedData, infoHash),
  ).resolves.not.toThrow();
});

it("throws for show torrents if the item is a movie", async ({
  indexedMovieContext: { indexedMovie },
  infoHash,
}) => {
  const rawTitle = `${indexedMovie.title} S01E01`;
  const parsedData = parse(rawTitle);

  await expect(
    validateTorrent(indexedMovie.id, parsedData, infoHash),
  ).rejects.toThrow(
    new SkippedTorrentError(
      `Skipping show torrent for movie`,
      indexedMovie.title,
      parsedData.rawTitle,
      infoHash,
    ),
  );
});

it("throws for torrents with an incorrect number of seasons for ended shows", async ({
  em,
  indexedShowContext: { indexedShow },
  infoHash,
}) => {
  const rawTitle = `${indexedShow.title}: S01-03`;

  em.persist(indexedShow);
  em.assign(indexedShow, { status: "ended" });

  await em.flush();

  const parsedData = parse(rawTitle);

  await expect(
    validateTorrent(indexedShow.id, parsedData, infoHash),
  ).rejects.toThrow(
    new SkippedTorrentError(
      `Skipping torrent with incorrect number of seasons`,
      indexedShow.title,
      parsedData.rawTitle,
      infoHash,
    ),
  );
});

it("throws for torrents with an incorrect number of seasons for continuing shows", async ({
  em,
  indexedShowContext: { indexedShow },
  infoHash,
}) => {
  const rawTitle = `${indexedShow.title}: S01-03`;

  em.persist(indexedShow);
  em.assign(indexedShow, { status: "continuing" });

  await em.flush();

  const parsedData = parse(rawTitle);

  await expect(
    validateTorrent(indexedShow.id, parsedData, infoHash),
  ).rejects.toThrow(
    new SkippedTorrentError(
      `Skipping torrent with incorrect number of seasons`,
      indexedShow.title,
      parsedData.rawTitle,
      infoHash,
    ),
  );
});

it("does not throw for torrents that do not contain the most recent season for continuing shows", async ({
  em,
  indexedShowContext: { indexedShow },
  infoHash,
}) => {
  const rawTitle = `${indexedShow.title}: S01-05`;

  em.persist(indexedShow);
  em.assign(indexedShow, { status: "continuing" });

  await em.flush();

  const parsedData = parse(rawTitle);

  await expect(
    validateTorrent(indexedShow.id, parsedData, infoHash),
  ).resolves.not.toThrow();
});

it("does not throw for torrents that contain all seasons for ended shows", async ({
  em,
  indexedShowContext: { indexedShow },
  infoHash,
}) => {
  const rawTitle = `${indexedShow.title}: S01-06`;

  em.persist(indexedShow);
  em.assign(indexedShow, { status: "ended" });

  await em.flush();

  const parsedData = parse(rawTitle);

  await expect(
    validateTorrent(indexedShow.id, parsedData, infoHash),
  ).resolves.not.toThrow();
});

it("throws for torrents with no seasons and episodes for show-like items", async ({
  indexedShowContext: { indexedShow },
  infoHash,
}) => {
  const rawTitle = indexedShow.title;

  const parsedData = parse(rawTitle);

  await expect(
    validateTorrent(indexedShow.id, parsedData, infoHash),
  ).rejects.toThrow(
    new SkippedTorrentError(
      `Skipping torrent with no seasons or episodes for show item`,
      indexedShow.title,
      parsedData.rawTitle,
      infoHash,
    ),
  );
});

it("throws for torrents with incorrect number of episodes for single-season shows", async ({
  em,
  indexedShowContext: { indexedShow },
  infoHash,
}) => {
  const rawTitle = `${indexedShow.title}: S01 E01-05`;

  const [, ...seasonsToRemove] = indexedShow.seasons;

  em.remove(seasonsToRemove);

  await em.flush();

  const parsedData = parse(rawTitle);

  await expect(
    validateTorrent(indexedShow.id, parsedData, infoHash),
  ).rejects.toThrow(
    new SkippedTorrentError(
      `Skipping torrent with incorrect number of episodes for single-season show`,
      indexedShow.title,
      parsedData.rawTitle,
      infoHash,
    ),
  );
});

it("does not throw for torrents with the correct number of episodes for single-season shows", async ({
  em,
  indexedShowContext: { indexedShow },
  infoHash,
}) => {
  const rawTitle = `${indexedShow.title}: S01 E01-10`;

  const [, ...seasonsToRemove] = indexedShow.seasons;

  em.remove(seasonsToRemove);

  await em.flush();

  const parsedData = parse(rawTitle);

  await expect(
    validateTorrent(indexedShow.id, parsedData, infoHash),
  ).resolves.not.toThrow();
});

it("does not throw for torrents that have no seasons, but the correct absolute episode range for season items", async ({
  indexedShowContext: { indexedShow },
  infoHash,
}) => {
  const [, , season] = indexedShow.seasons;

  expect.assert(season);

  const rawTitle = `${indexedShow.title} ${indexedShow.year?.toString() ?? ""} 20-50`;

  const parsedData = parse(rawTitle);

  await expect(
    validateTorrent(season.id, parsedData, infoHash),
  ).resolves.not.toThrow();
});

it("throws for torrents that have no seasons and do not have the correct absolute episode range for season items", async ({
  indexedShowContext: { indexedShow },
  infoHash,
}) => {
  const [, , season] = indexedShow.seasons;

  expect.assert(season);

  const rawTitle = `${indexedShow.title} ${indexedShow.year?.toString() ?? ""} 1-10`;

  const parsedData = parse(rawTitle);

  await expect(
    validateTorrent(season.id, parsedData, infoHash),
  ).rejects.toThrow(
    new SkippedTorrentError(
      `Skipping torrent with incorrect absolute episode range for season item`,
      season.fullTitle,
      parsedData.rawTitle,
      infoHash,
    ),
  );
});

it("throws for torrents with incorrect season number for season items", async ({
  indexedShowContext: { indexedShow },
  season,
  infoHash,
}) => {
  const rawTitle = `${indexedShow.title} ${indexedShow.year?.toString() ?? ""} S02 E01-10`;

  const parsedData = parse(rawTitle);

  await expect(async () =>
    validateTorrent(season.id, parsedData, infoHash),
  ).rejects.toThrow(
    new SkippedTorrentError(
      `Skipping torrent with incorrect season number for season item`,
      season.fullTitle,
      parsedData.rawTitle,
      infoHash,
    ),
  );
});

it("does not throw for torrents with an unknown number of episodes for season items", async ({
  indexedShowContext: { indexedShow },
  season,
  infoHash,
}) => {
  const rawTitle = `${indexedShow.title} ${indexedShow.year?.toString() ?? ""} S01`;

  const parsedData = parse(rawTitle);

  await expect(
    validateTorrent(season.id, parsedData, infoHash),
  ).resolves.not.toThrow();
});

it("throws for torrents with incorrect episodes for season items", async ({
  indexedShowContext: { indexedShow },
  season,
  infoHash,
}) => {
  const rawTitle = `${indexedShow.title} ${indexedShow.year?.toString() ?? ""} S01 E30-50`;

  const parsedData = parse(rawTitle);

  await expect(
    validateTorrent(season.id, parsedData, infoHash),
  ).rejects.toThrow(
    new SkippedTorrentError(
      `Skipping torrent with incorrect episodes for season item`,
      season.fullTitle,
      parsedData.rawTitle,
      infoHash,
    ),
  );
});

it("throws for torrents with incorrect episode number for episode items", async ({
  indexedShowContext: { indexedShow },
  episode,
  infoHash,
}) => {
  const rawTitle = `${indexedShow.title} ${indexedShow.year?.toString() ?? ""} S01 E30-50`;

  const parsedData = parse(rawTitle);

  await expect(
    validateTorrent(episode.id, parsedData, infoHash),
  ).rejects.toThrow(
    new SkippedTorrentError(
      `Skipping torrent with incorrect episode number for episode item`,
      episode.fullTitle,
      parsedData.rawTitle,
      infoHash,
    ),
  );
});

it("throws for torrents with incorrect season number for episode items", async ({
  indexedShowContext: { indexedShow },
  episode,
  infoHash,
}) => {
  const rawTitle = `${indexedShow.title} ${indexedShow.year?.toString() ?? ""} S02E01`;

  const parsedData = parse(rawTitle);

  await expect(
    validateTorrent(episode.id, parsedData, infoHash),
  ).rejects.toThrow(
    new SkippedTorrentError(
      `Skipping torrent with incorrect season number for episode item`,
      episode.fullTitle,
      parsedData.rawTitle,
      infoHash,
    ),
  );
});

it("throws for torrents with no episodes for episode items", async ({
  indexedShowContext: { indexedShow },
  episode,
  infoHash,
}) => {
  const rawTitle = `${indexedShow.title} ${indexedShow.year?.toString() ?? ""}`;

  const parsedData = parse(rawTitle);

  await expect(
    validateTorrent(episode.id, parsedData, infoHash),
  ).rejects.toThrow(
    new SkippedTorrentError(
      `Skipping torrent with no seasons or episodes for episode item`,
      episode.fullTitle,
      parsedData.rawTitle,
      infoHash,
    ),
  );
});

it("does not throw for torrents with the IMDb numbering of an episode item", async ({
  em,
  indexedShowContext: { indexedShow },
  episode,
  infoHash,
}) => {
  em.persist(episode);
  em.assign(episode, { imdbSeasonNumber: 0, imdbEpisodeNumber: 64 });

  await em.flush();

  const parsedData = parse(`${indexedShow.title} S00E64 1080p WEB-DL`);

  await expect(
    validateTorrent(episode.id, parsedData, infoHash),
  ).resolves.not.toThrow();
});

it("does not throw for torrents with the indexer numbering of an episode item that also has IMDb numbering", async ({
  em,
  indexedShowContext: { indexedShow },
  episode,
  infoHash,
}) => {
  em.persist(episode);
  em.assign(episode, { imdbSeasonNumber: 0, imdbEpisodeNumber: 64 });

  await em.flush();

  const parsedData = parse(`${indexedShow.title} S01E01 1080p WEB-DL`);

  await expect(
    validateTorrent(episode.id, parsedData, infoHash),
  ).resolves.not.toThrow();
});

it.for([
  ["the IMDb season with the indexer episode", "S00E01"],
  ["the indexer season with the IMDb episode", "S01E64"],
  ["a different IMDb episode", "S00E65"],
] as const)(
  "throws for torrents with %s for episode items with IMDb numbering",
  async (
    [, numbering],
    { em, indexedShowContext: { indexedShow }, episode, infoHash },
  ) => {
    em.persist(episode);
    em.assign(episode, { imdbSeasonNumber: 0, imdbEpisodeNumber: 64 });

    await em.flush();

    const parsedData = parse(`${indexedShow.title} ${numbering} 1080p WEB-DL`);

    await expect(
      validateTorrent(episode.id, parsedData, infoHash),
    ).rejects.toThrow(SkippedTorrentError);
  },
);

it("throws for torrents with a special's numbering for episode items without IMDb numbering", async ({
  indexedShowContext: { indexedShow },
  episode,
  infoHash,
}) => {
  const parsedData = parse(`${indexedShow.title} S00E64 1080p WEB-DL`);

  await expect(
    validateTorrent(episode.id, parsedData, infoHash),
  ).rejects.toThrow(SkippedTorrentError);
});

it("throws for torrents that do not match the media item's country", async ({
  em,
  indexedMovieContext: { indexedMovie },
  infoHash,
}) => {
  const rawTitle = `${indexedMovie.title} ${indexedMovie.year?.toString() ?? ""} [US]`;

  em.persist(indexedMovie);
  em.assign(indexedMovie, { country: "UK" });

  await em.flush();

  const parsedData = parse(rawTitle);

  await expect(
    validateTorrent(indexedMovie.id, parsedData, infoHash),
  ).rejects.toThrow(
    new SkippedTorrentError(
      `Skipping torrent with incorrect country`,
      indexedMovie.title,
      parsedData.rawTitle,
      infoHash,
    ),
  );
});

it("does not throw for torrents that do not match the media item's country if the media item is anime", async ({
  em,
  indexedMovieContext: { indexedMovie },
  infoHash,
}) => {
  const rawTitle = `${indexedMovie.title} ${indexedMovie.year?.toString() ?? ""} [US]`;

  em.persist(indexedMovie);
  em.assign(indexedMovie, {
    country: "UK",
    language: "jp",
    genres: ["animation", "anime"],
  });

  await em.flush();

  const parsedData = parse(rawTitle);

  await expect(
    validateTorrent(indexedMovie.id, parsedData, infoHash),
  ).resolves.not.toThrow();
});

it("throws for torrents that do not match the media item's year (± 1 year)", async ({
  em,
  indexedMovieContext: { indexedMovie },
  infoHash,
}) => {
  const badTitles = [
    `${indexedMovie.fullTitle} 2018 1080p`,
    `${indexedMovie.fullTitle} 2022 1080p`,
  ] as const;

  const goodTitles = [
    `${indexedMovie.fullTitle} 2019 1080p`,
    `${indexedMovie.fullTitle} 2020 1080p`,
    `${indexedMovie.fullTitle} 2021 1080p`,
  ] as const;

  em.persist(indexedMovie);
  em.assign(indexedMovie, { year: 2020 });

  await em.flush();

  for (const rawTitle of badTitles) {
    const parsedData = parse(rawTitle);

    await expect(
      validateTorrent(indexedMovie.id, parsedData, infoHash),
    ).rejects.toThrow(
      new SkippedTorrentError(
        `Skipping torrent with incorrect year`,
        indexedMovie.title,
        parsedData.rawTitle,
        infoHash,
      ),
    );
  }

  for (const rawTitle of goodTitles) {
    const parsedData = parse(rawTitle);

    await expect(
      validateTorrent(indexedMovie.id, parsedData, infoHash),
    ).resolves.not.toThrow();
  }
});
