import {
  BlacklistedStream,
  MediaItem,
} from "@repo/util-plugin-sdk/dto/entities";

import { faker } from "@faker-js/faker";
import { ValidationError } from "@mikro-orm/core";
import { expect } from "vitest";

import { it as baseIt } from "#__tests__/test-context.ts";

import { ManualScrapeStreamNotFoundError } from "./errors/manual-scrape-stream-not-found-error.ts";

import type { UUID } from "node:crypto";

const it = baseIt.extend(
  "findItem",
  ({ em }) =>
    async (id: UUID) =>
      em.fork().findOneOrFail(MediaItem, id, {
        populate: ["streams", "filesystemEntries", "blacklistedStreams"],
      }),
);

it("replaces a completed item's streams with the selected stream from the latest manual scrape", async ({
  completedMovieContext: { completedMovie },
  findItem,
  services: { manualScrapeService },
}) => {
  const infoHash = faker.git.commitSha();
  const rawTitle = `${completedMovie.title} 2160p`;

  await manualScrapeService.cacheResult(completedMovie.id, {
    streams: { [infoHash]: rawTitle },
  });

  await manualScrapeService.selectStream(completedMovie.id, infoHash);

  const item = await findItem(completedMovie.id);

  expect(item.state).toBe("scraped");
  expect(item.activeStream).toBeNull();
  expect(item.filesystemEntries).toHaveLength(0);
  expect(item.streams.map(({ infoHash: hash }) => hash)).toStrictEqual([
    infoHash,
  ]);
  expect(item.streams[0]?.parsedData.rawTitle).toBe(rawTitle);
});

it("selects a stream already stored on the item without a manual scrape", async ({
  scrapedMovieContext: {
    scrapedMovie,
    streams: [, storedStream],
  },
  findItem,
  services: { manualScrapeService },
}) => {
  expect.assert(storedStream);

  await manualScrapeService.selectStream(
    scrapedMovie.id,
    storedStream.infoHash,
  );

  const item = await findItem(scrapedMovie.id);

  expect(item.streams.map(({ infoHash }) => infoHash)).toStrictEqual([
    storedStream.infoHash,
  ]);
});

it("removes the stream's blacklisting on the item and its descendants", async ({
  em,
  factories: { streamFactory },
  indexedShowContext: {
    seasons: [season],
  },
  services: { manualScrapeService },
}) => {
  expect.assert(season);

  const stream = await streamFactory.createOne();
  const [episode] = await season.episodes.loadItems();

  expect.assert(episode);

  for (const mediaItem of [season, episode]) {
    em.create(BlacklistedStream, {
      mediaItem,
      stream,
      plugin: "@repo/plugin-test",
      provider: "realdebrid",
    });
  }

  await em.flush();

  await manualScrapeService.cacheResult(season.id, {
    streams: { [stream.infoHash]: stream.parsedData.rawTitle },
  });

  await manualScrapeService.selectStream(season.id, stream.infoHash);

  await expect(
    em.fork().count(BlacklistedStream, { stream: stream.infoHash }),
  ).resolves.toBe(0);
});

it("rejects a stream that isn't in the latest manual scrape", async ({
  indexedMovieContext: { indexedMovie },
  services: { manualScrapeService },
}) => {
  await expect(
    manualScrapeService.selectStream(indexedMovie.id, faker.git.commitSha()),
  ).rejects.toThrow(ManualScrapeStreamNotFoundError);
});

it("rejects an unreleased item", async ({
  seeders: { seedUnreleasedMovie },
  services: { manualScrapeService },
}) => {
  const { movie } = await seedUnreleasedMovie();

  await expect(
    manualScrapeService.getItemToManuallyScrape(movie.id),
  ).rejects.toThrow(ValidationError);
});

it("rejects an item that hasn't been requested", async ({
  em,
  seeders: { seedPartiallyRequestedShow },
  services: { manualScrapeService },
}) => {
  await seedPartiallyRequestedShow();

  const unrequestedItem = await em.findOneOrFail(MediaItem, {
    isRequested: false,
  });

  await expect(
    manualScrapeService.getItemToManuallyScrape(unrequestedItem.id),
  ).rejects.toThrow(ValidationError);
});

it.for(["movie", "show", "season", "episode"] as const)(
  "makes a %s scraped, so it can be downloaded",
  async (
    type,
    {
      findItem,
      indexedMovieContext: { indexedMovie },
      indexedShowContext: { indexedShow, seasons, episodes },
      services: { manualScrapeService },
    },
  ) => {
    const items = {
      movie: indexedMovie,
      show: indexedShow,
      season: seasons[0],
      episode: episodes[0],
    };

    const target = items[type];

    expect.assert(target);

    const infoHash = faker.git.commitSha();

    await manualScrapeService.cacheResult(target.id, {
      streams: { [infoHash]: `${target.title} 1080p` },
    });

    await manualScrapeService.selectStream(target.id, infoHash);

    const item = await findItem(target.id);

    expect(item.state).toBe("scraped");
  },
);

it("lists a show's seasons and episodes after the show", async ({
  indexedShowContext: { indexedShow, seasons, episodes },
  services: { manualScrapeService },
}) => {
  const items = await manualScrapeService.getItemWithDescendants(
    indexedShow.id,
  );

  expect(items[0]?.id).toBe(indexedShow.id);
  expect(new Set(items.map(({ id }) => id))).toStrictEqual(
    new Set([indexedShow, ...seasons, ...episodes].map(({ id }) => id)),
  );
});
