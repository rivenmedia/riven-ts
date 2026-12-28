import { ItemRequest, MediaItem } from "@repo/util-plugin-sdk/dto/entities";
import {
  RTN,
  createRankingModel,
  createSettings,
  parse,
} from "@repo/util-rank-torrent-name";

import { expect, vi } from "vitest";

import { it as baseIt } from "#__tests__/test-context.ts";
import * as rankingEngineModule from "#ranking/ranking-engine.ts";
import { invalidateRankingEngine } from "#ranking/ranking-engine.ts";

import { rankStreamsProcessor } from "./rank-streams.processor.ts";

import type { MainRunnerMachineIntake } from "#state-machines/main-runner/index.ts";

const it = baseIt
  .extend(
    "spyOnGetRankingEngine",
    () => () => vi.spyOn(rankingEngineModule, "getRankingEngine"),
  )
  .extend("streams", async ({ factories: { streamFactory } }) =>
    streamFactory.create(6),
  );

it.beforeEach(({ spyOnGetRankingEngine }) => {
  invalidateRankingEngine();

  spyOnGetRankingEngine().mockResolvedValue(
    new RTN(
      createRankingModel({
        bluray: 0,
        webrip: 0,
        avc: 0,
        mp3: 10_000,
        atmos: 20_000,
        dolbyDigitalPlus: 100_000,
      }),
      createSettings({
        resolutions: {
          r2160p: true,
        },
      }),
    ),
  );
});

it("does not include trashed streams", async ({
  createMockJob,
  streams,
  indexedMovieContext: { indexedMovie },
  mockSentryScope,
  services,
}) => {
  expect.assert(streams[0]);
  expect.assert(streams[1]);
  expect.assert(streams[2]);

  const job = await createMockJob({
    id: indexedMovie.id,
    streams: {
      [streams[0].infoHash]: `${indexedMovie.title} 720p bdrip`,
      [streams[1].infoHash]: `${indexedMovie.title} 1080p`,
      [streams[2].infoHash]: indexedMovie.title,
    },
  });

  const result = await rankStreamsProcessor(
    {
      job,
      scope: mockSentryScope,
    },
    {
      sendEvent: vi.fn<MainRunnerMachineIntake>(),
      services,
      plugins: new Map(),
    },
  );

  expect(result).toStrictEqual(
    expect.not.arrayContaining([
      expect.objectContaining({
        data: expect.objectContaining({
          rawTitle: `${indexedMovie.title} 720p bdrip`,
        }),
      }),
    ]),
  );
});

it("sorts torrents by resolution and rank within the same resolution", async ({
  createMockJob,
  indexedMovieContext: { indexedMovie },
  mockSentryScope,
  streams,
  services,
}) => {
  expect.assert(streams[0]);
  expect.assert(streams[1]);
  expect.assert(streams[2]);
  expect.assert(streams[3]);
  expect.assert(streams[4]);
  expect.assert(streams[5]);

  const job = await createMockJob({
    id: indexedMovie.id,
    streams: {
      [streams[0].infoHash]: `${indexedMovie.title} 720p`,
      [streams[1].infoHash]: `${indexedMovie.title} 720p DDP`,
      [streams[2].infoHash]: `${indexedMovie.title} 1080p`,
      [streams[3].infoHash]: `${indexedMovie.title} 1080p atmos`,
      [streams[4].infoHash]: indexedMovie.title,
      [streams[5].infoHash]: `${indexedMovie.title} mp3`,
    },
  });

  const result = await rankStreamsProcessor(
    {
      job,
      scope: mockSentryScope,
    },
    {
      sendEvent: vi.fn<MainRunnerMachineIntake>(),
      services,
      plugins: new Map(),
    },
  );

  expect(result).toStrictEqual([
    expect.objectContaining({
      data: expect.objectContaining({
        rawTitle: `${indexedMovie.title} 720p DDP`,
      }),
    }),
    expect.objectContaining({
      data: expect.objectContaining({
        rawTitle: `${indexedMovie.title} 1080p atmos`,
      }),
    }),
    expect.objectContaining({
      data: expect.objectContaining({
        rawTitle: `${indexedMovie.title} mp3`,
      }),
    }),
    expect.objectContaining({
      data: expect.objectContaining({
        rawTitle: `${indexedMovie.title} 1080p`,
      }),
    }),
    expect.objectContaining({
      data: expect.objectContaining({
        rawTitle: `${indexedMovie.title} 720p`,
      }),
    }),
    expect.objectContaining({
      data: expect.objectContaining({
        rawTitle: indexedMovie.title,
      }),
    }),
  ]);
});

it.for([
  { preferredResolution: "2160p", expected: ["4k", "720p", "1080p"] },
  { preferredResolution: "480p", expected: ["720p", "4k", "1080p"] },
  { preferredResolution: null, expected: ["720p", "4k", "1080p"] },
] as const)(
  "breaks rank ties by resolution with preference $preferredResolution",
  async (
    { preferredResolution, expected },
    {
      createMockJob,
      em,
      indexedMovieContext: { indexedMovie },
      mockSentryScope,
      services,
      streams,
    },
  ) => {
    expect.assert(streams[0]);
    expect.assert(streams[1]);
    expect.assert(streams[2]);
    expect.assert(streams[3]);

    await em.nativeUpdate(MediaItem, indexedMovie.id, {
      title: "Example Item",
    });
    await em.nativeUpdate(ItemRequest, indexedMovie.itemRequest.id, {
      preferredResolution,
    });

    const job = await createMockJob({
      id: indexedMovie.id,
      streams: {
        [streams[0].infoHash]: "Example Item 720p DDP",
        [streams[1].infoHash]: "Example Item 1080p",
        [streams[2].infoHash]: "Example Item 2160p",
        [streams[3].infoHash]: "Example Item 480p",
      },
    });

    const result = await rankStreamsProcessor(
      { job, scope: mockSentryScope },
      {
        sendEvent: vi.fn<MainRunnerMachineIntake>(),
        services,
        plugins: new Map(),
      },
    );

    expect(result.map(({ data }) => data.resolution)).toStrictEqual(expected);
  },
);

it("handles foreign language movies with aliases correctly", async ({
  createMockJob,
  seeders: { seedForeignLanguageMovie },
  streams,
  mockSentryScope,
  services,
}) => {
  expect.assert(streams[0]);
  expect.assert(streams[1]);
  expect.assert(streams[2]);

  const { movie: foreignLanguageMovie } = await seedForeignLanguageMovie();

  const job = await createMockJob({
    id: foreignLanguageMovie.id,
    streams: {
      [streams[0].infoHash]: "Película Extranjera 1080p BluRay",
      [streams[1].infoHash]: "Film Étranger 720p",
      [streams[2].infoHash]: "Foreign Movie 1080p",
    },
  });

  const result = await rankStreamsProcessor(
    {
      job,
      scope: mockSentryScope,
    },
    {
      sendEvent: vi.fn<MainRunnerMachineIntake>(),
      services,
      plugins: new Map(),
    },
  );

  expect(result).toStrictEqual([
    expect.objectContaining({
      data: expect.objectContaining({
        rawTitle: "Película Extranjera 1080p BluRay",
      }),
    }),
    expect.objectContaining({
      data: expect.objectContaining({
        rawTitle: "Foreign Movie 1080p",
      }),
    }),
    expect.objectContaining({
      data: expect.objectContaining({
        rawTitle: "Film Étranger 720p",
      }),
    }),
  ]);
});

it("handles foreign language shows with aliases correctly", async ({
  createMockJob,
  seeders: { seedForeignLanguageShow },
  streams,
  mockSentryScope,
  services,
}) => {
  expect.assert(streams[0]);
  expect.assert(streams[1]);
  expect.assert(streams[2]);

  const { show: foreignLanguageShow } = await seedForeignLanguageShow();

  const job = await createMockJob({
    id: foreignLanguageShow.id,
    streams: {
      [streams[0].infoHash]: "Espectáculo Extranjero 1080p BluRay",
      [streams[1].infoHash]: "Spectacle Étranger 720p",
      [streams[2].infoHash]: "Foreign Show 1080p",
    },
  });

  const result = await rankStreamsProcessor(
    {
      job,
      scope: mockSentryScope,
    },
    {
      sendEvent: vi.fn<MainRunnerMachineIntake>(),
      services,
      plugins: new Map(),
    },
  );

  expect(result).toStrictEqual([
    expect.objectContaining({
      data: expect.objectContaining({
        rawTitle: "Espectáculo Extranjero 1080p BluRay",
      }),
    }),
    expect.objectContaining({
      data: expect.objectContaining({
        rawTitle: "Foreign Show 1080p",
      }),
    }),
    expect.objectContaining({
      data: expect.objectContaining({
        rawTitle: "Spectacle Étranger 720p",
      }),
    }),
  ]);
});

it("uses one engine snapshot for the whole job", async ({
  createMockJob,
  indexedMovieContext: { indexedMovie },
  mockSentryScope,
  streams,
  services,
}) => {
  expect.assert(streams[0]);
  expect.assert(streams[1]);
  expect.assert(streams[2]);

  const engine = await rankingEngineModule.getRankingEngine({
    ...services,
    environment: {},
  });
  const rankTorrent = vi
    .spyOn(engine, "rankTorrent")
    .mockImplementation((...args) => {
      invalidateRankingEngine();

      return RTN.prototype.rankTorrent.apply(engine, args);
    });

  vi.mocked(rankingEngineModule.getRankingEngine).mockClear();
  vi.mocked(rankingEngineModule.getRankingEngine).mockResolvedValue(engine);

  const job = await createMockJob({
    id: indexedMovie.id,
    streams: {
      [streams[0].infoHash]: `${indexedMovie.title} 720p`,
      [streams[1].infoHash]: `${indexedMovie.title} 1080p`,
      [streams[2].infoHash]: indexedMovie.title,
    },
  });

  await rankStreamsProcessor(
    { job, scope: mockSentryScope },
    {
      sendEvent: vi.fn<MainRunnerMachineIntake>(),
      services,
      plugins: new Map(),
    },
  );

  expect(rankingEngineModule.getRankingEngine).toHaveBeenCalledOnce();
  expect(rankTorrent).toHaveBeenCalledTimes(3);
});

it.for([
  {
    isAnime: true,
    dubbedAnimeOnly: false,
    expected: ["dubbed", "non-dubbed"],
  },
  { isAnime: true, dubbedAnimeOnly: true, expected: ["dubbed"] },
  {
    isAnime: false,
    dubbedAnimeOnly: true,
    expected: ["dubbed", "non-dubbed"],
  },
])(
  "ranks $expected torrents (anime: $isAnime, dubbed anime only: $dubbedAnimeOnly)",
  async (
    { isAnime, dubbedAnimeOnly, expected },
    {
      em,
      createMockJob,
      indexedMovieContext: { indexedMovie },
      mockSentryScope,
      overrideRuntimeSettings,
      services,
      factories: { streamFactory },
    },
  ) => {
    overrideRuntimeSettings({ general: { scraping: { dubbedAnimeOnly } } });

    // A fixed title, as some generated titles (e.g. "The Old Man and the Sea") are rejected by the ranking engine
    const title = "Example Item";

    await em.nativeUpdate(
      MediaItem,
      { id: indexedMovie.id },
      isAnime
        ? { title, language: "ja", genres: ["Animation", "Anime"] }
        : { title, language: "en", genres: ["Action"] },
    );

    const dubbedStream = await streamFactory.createOne({
      parsedData: parse("Example.Item.2024.1080p.DUBBED.BluRay.x264-GROUP"),
    });
    const nonDubbedStream = await streamFactory.createOne({
      parsedData: parse("Example.Item.2024.1080p.BluRay.x264-GROUP"),
    });

    const job = await createMockJob({
      id: indexedMovie.id,
      streams: {
        [dubbedStream.infoHash]: `${title} 1080p`,
        [nonDubbedStream.infoHash]: `${title} 720p`,
      },
    });

    const result = await rankStreamsProcessor(
      { job, scope: mockSentryScope },
      {
        sendEvent: vi.fn<MainRunnerMachineIntake>(),
        services,
        plugins: new Map(),
      },
    );

    const labels = new Map([
      [dubbedStream.infoHash, "dubbed"],
      [nonDubbedStream.infoHash, "non-dubbed"],
    ]);

    expect(
      result
        .map(({ hash }) => labels.get(hash) ?? hash)
        .toSorted((a, b) => a.localeCompare(b)),
    ).toStrictEqual(expected);
  },
);
