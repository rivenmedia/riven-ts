import {
  BlacklistedStream,
  MediaItem,
} from "@repo/util-plugin-sdk/dto/entities";
import {
  RTN,
  createRankingModel,
  createSettings,
  parse,
} from "@repo/util-rank-torrent-name";

import { faker } from "@faker-js/faker";
import { ref } from "@mikro-orm/core";
import { expect, vi } from "vitest";

import { it as baseIt } from "#__tests__/test-context.ts";
import * as rankingEngineModule from "#ranking/ranking-engine.ts";
import { invalidateRankingEngine } from "#ranking/ranking-engine.ts";

import { manualScrapeProcessor } from "./manual-scrape.processor.ts";
import * as getCachedStreamsModule from "./utilities/get-cached-streams.ts";
import * as getScraperResultsModule from "./utilities/get-scraper-results.ts";

import type { MainRunnerMachineIntake } from "#state-machines/main-runner/index.ts";
import type { Movie } from "@repo/util-plugin-sdk/dto/entities";
import type { UUID } from "node:crypto";

const it = baseIt
  .extend(
    "spyOnGetScraperResults",
    () => () => vi.spyOn(getScraperResultsModule, "getScraperResults"),
  )
  .extend(
    "runProcessor",
    ({ createMockJob, createMockJobChildKey, mockSentryScope, services }) =>
      async (id: UUID, freshTitles: Record<string, string>) => {
        const job = await createMockJob({ id });

        vi.spyOn(job, "getChildrenValues").mockResolvedValue({
          [createMockJobChildKey("scrape-item.parse-scrape-results")]: {
            id,
            results: Object.fromEntries(
              Object.entries(freshTitles).map(([infoHash, rawTitle]) => [
                infoHash,
                parse(rawTitle),
              ]),
            ),
          },
        });

        return manualScrapeProcessor(
          { job, scope: mockSentryScope },
          {
            sendEvent: vi.fn<MainRunnerMachineIntake>(),
            services,
            plugins: new Map(),
          },
        );
      },
  )
  .extend(
    "addStoredStream",
    ({ em, factories: { streamFactory } }) =>
      async (movie: Movie, rawTitle: string) => {
        const stream = await streamFactory.createOne({
          parsedData: parse(rawTitle),
        });

        movie.streams.add(stream);

        await em.persist(movie).flush();

        return stream;
      },
  );

it.beforeEach(({ spyOnGetScraperResults }) => {
  invalidateRankingEngine();

  vi.spyOn(rankingEngineModule, "getRankingEngine").mockResolvedValue(
    new RTN(
      createRankingModel({
        bluray: 0,
        webrip: 0,
        avc: 0,
        mp3: 10_000,
        atmos: 20_000,
        dolbyDigitalPlus: 100_000,
      }),
      createSettings({ resolutions: { r2160p: true } }),
    ),
  );

  spyOnGetScraperResults().mockResolvedValue({
    outcomes: [],
    foundBy: new Map(),
  });
});

it("ranks fresh and stored streams together in the order Riven tries them", async ({
  addStoredStream,
  indexedMovieContext: { indexedMovie },
  runProcessor,
}) => {
  const { title } = indexedMovie;

  await addStoredStream(indexedMovie, `${title} 1080p atmos`);

  const { streams } = await runProcessor(indexedMovie.id, {
    [faker.git.commitSha()]: `${title} 1080p`,
    [faker.git.commitSha()]: `${title} 720p DDP`,
    [faker.git.commitSha()]: `${title} 720p bdrip`,
  });

  expect(streams.map(({ rawTitle }) => rawTitle)).toStrictEqual([
    `${title} 720p DDP`,
    `${title} 1080p atmos`,
    `${title} 1080p`,
  ]);

  expect(streams.map(({ previouslyFound }) => previouslyFound)).toStrictEqual([
    false,
    true,
    false,
  ]);
});

it("flags the active stream and where each stream is blacklisted", async ({
  addStoredStream,
  em,
  indexedMovieContext: { indexedMovie },
  runProcessor,
}) => {
  const { title } = indexedMovie;

  const activeStream = await addStoredStream(indexedMovie, `${title} 1080p`);
  const blacklistedStream = await addStoredStream(
    indexedMovie,
    `${title} 720p`,
  );

  indexedMovie.activeStream = ref(activeStream);

  em.create(BlacklistedStream, {
    mediaItem: indexedMovie,
    stream: blacklistedStream,
    plugin: "@repo/plugin-test",
    provider: "realdebrid",
  });

  await em.flush();

  const { streams } = await runProcessor(indexedMovie.id, {});

  expect(streams).toStrictEqual([
    expect.objectContaining({
      infoHash: activeStream.infoHash,
      isActive: true,
      blacklistedOn: [],
    }),
    expect.objectContaining({
      infoHash: blacklistedStream.infoHash,
      isActive: false,
      blacklistedOn: [{ plugin: "@repo/plugin-test", provider: "realdebrid" }],
    }),
  ]);
});

it("reports each scraper's outcome and which scrapers found each stream", async ({
  indexedMovieContext: { indexedMovie },
  runProcessor,
  spyOnGetScraperResults,
}) => {
  const infoHash = faker.git.commitSha();
  const outcomes = [
    {
      plugin: "@repo/plugin-comet",
      succeeded: false,
      streamCount: 0,
      error: "Request timed out",
    },
    {
      plugin: "@repo/plugin-torrentio",
      succeeded: true,
      streamCount: 1,
      error: null,
    },
  ];

  spyOnGetScraperResults().mockResolvedValue({
    outcomes,
    foundBy: new Map([[infoHash.toLowerCase(), ["@repo/plugin-torrentio"]]]),
  });

  const result = await runProcessor(indexedMovie.id, {
    [infoHash]: `${indexedMovie.title} 1080p`,
  });

  expect(result.scrapers).toStrictEqual(outcomes);
  expect(result.streams).toStrictEqual([
    expect.objectContaining({ infoHash, foundBy: ["@repo/plugin-torrentio"] }),
  ]);
});

it("caches the ranked streams so one can be selected later", async ({
  indexedMovieContext: { indexedMovie },
  runProcessor,
  services: { manualScrapeService },
}) => {
  const infoHash = faker.git.commitSha();
  const rawTitle = `${indexedMovie.title} 1080p`;

  await runProcessor(indexedMovie.id, { [infoHash]: rawTitle });

  await expect(
    manualScrapeService.getCachedResult(indexedMovie.id),
  ).resolves.toStrictEqual({ streams: { [infoHash]: rawTitle } });
});

it("does not change the item", async ({
  em,
  indexedMovieContext: { indexedMovie },
  runProcessor,
}) => {
  await runProcessor(indexedMovie.id, {
    [faker.git.commitSha()]: `${indexedMovie.title} 1080p`,
  });

  const item = await em
    .fork()
    .findOneOrFail(MediaItem, indexedMovie.id, { populate: ["streams"] });

  expect(item).toMatchObject({
    state: "indexed",
    scrapedAt: null,
    scrapedTimes: 0,
    failedScrapeAttempts: 0,
  });
  expect(item.streams).toHaveLength(0);
});

it("lists where each stream is cached, and whether to show only cached streams at first", async ({
  indexedMovieContext: { indexedMovie },
  overrideRuntimeSettings,
  runProcessor,
}) => {
  overrideRuntimeSettings({
    general: { scraping: { manualScrapeShowCachedOnly: false } },
  });

  const { title } = indexedMovie;
  const cachedInfoHash = faker.git.commitSha();
  const uncachedInfoHash = faker.git.commitSha();

  const getCachedStreamsSpy = vi
    .spyOn(getCachedStreamsModule, "getCachedStreams")
    .mockResolvedValue({
      isChecked: true,
      cachedOn: new Map([
        [
          cachedInfoHash,
          [{ plugin: "@repo/plugin-stremthru", provider: "torbox", files: [] }],
        ],
      ]),
    });

  const result = await runProcessor(indexedMovie.id, {
    [cachedInfoHash]: `${title} 1080p`,
    [uncachedInfoHash]: `${title} 720p`,
  });

  expect(getCachedStreamsSpy).toHaveBeenCalledWith(
    expect.objectContaining({
      infoHashes: expect.arrayContaining([cachedInfoHash, uncachedInfoHash]),
      rivenContext: { mediaItemId: indexedMovie.id },
    }),
  );

  expect(result.isCacheChecked).toBe(true);
  expect(result.showCachedOnlyByDefault).toBe(false);
  expect(
    Object.fromEntries(
      result.streams.map(({ infoHash, cachedOn }) => [infoHash, cachedOn]),
    ),
  ).toStrictEqual({
    [cachedInfoHash]: [
      { plugin: "@repo/plugin-stremthru", provider: "torbox" },
    ],
    [uncachedInfoHash]: [],
  });
});
