// oxlint-disable sonarjs/no-clear-text-protocols -- `.invalid` hosts never resolve, and MSW answers these requests in-process
import { plugin as torrentioPlugin } from "@repo/plugin-torrentio";
import { journeyFixtures } from "@repo/util-e2e";
import { Movie } from "@repo/util-plugin-sdk/dto/entities";
import { parse } from "@repo/util-rank-torrent-name";

import { randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import path from "node:path";
import { setTimeout } from "node:timers/promises";
import { expect, onTestFinished } from "vitest";

import { it as baseIt } from "#__tests__/test-context.ts";
import { rankStreams } from "#message-queue/flows/process-media-item/steps/download/steps/rank-streams/utilities/rank-streams.ts";
import { mapItemsToFiles } from "#message-queue/sandboxed-jobs/jobs/map-items-to-files/utilities/map-items-to-files.ts";
import { gates } from "#mocks/utilities/gates.ts";
import {
  getRankingEngine,
  invalidateRankingEngine,
} from "#ranking/ranking-engine.ts";
import { syncRankingProfiles } from "#state-machines/bootstrap/actors/sync-ranking-profiles.actor.ts";

import { e2eManualScrapeScenario } from "./e2e-manual-scrape.scenario.ts";

import type { DebridFile } from "@repo/util-plugin-sdk/schemas/torrents/debrid-file";

const { manualScrape } = journeyFixtures;

const stremThruTorz = "http://stremthru.e2e.invalid/v0/store/torz";
const [, selectedTorrent] = manualScrape.rankedTorrents;

const it = baseIt
  .extend("scenarioHandlers", { auto: true }, ({ server }, { onCleanup }) => {
    server.use(...(e2eManualScrapeScenario.handlers ?? []));

    // Releases any add-magnet request a test leaves held
    onCleanup(() => {
      gates.clear();
      gates.reopen();
    });
  })
  .extend("seededMovie", async ({ em, orm }) => {
    await e2eManualScrapeScenario.seed(em);

    return orm.em.fork().findOneOrFail(Movie, {
      tmdbId: manualScrape.movie.tmdbId.toString(),
    });
  })
  .extend("torrentioStreams", async () => {
    // The URL Riven's Torrentio plugin requests, with its default filter
    const { filter } = torrentioPlugin.settingsSchema.parse({});

    expect.assert(typeof filter === "string");

    const response = await fetch(
      `https://torrentio.strem.fun/${filter}/stream/movie/${manualScrape.movie.imdbId}.json`,
    );
    const { streams } = (await response.json()) as {
      streams: { infoHash: string; title: string }[];
    };

    return streams;
  });

/** Settles with `held` if the promise is still pending after a short wait */
const held = Symbol("held");
const settledValue = async (promise: Promise<unknown>) =>
  Promise.race([promise, setTimeout(50, held)]);

it("seeds a requested, completed movie that Torrentio finds by its IMDB ID", ({
  seededMovie,
}) => {
  expect(seededMovie).toMatchObject({
    title: manualScrape.movie.title,
    imdbId: manualScrape.movie.imdbId,
    state: "completed",
    isRequested: true,
  });
});

it("answers Torrentio with the ranked and trash torrents, without holding the scrape", ({
  torrentioStreams,
}) => {
  expect(torrentioStreams.map(({ infoHash }) => infoHash)).toStrictEqual([
    ...manualScrape.rankedTorrents.map(({ infohash }) => infohash),
    manualScrape.trashTorrent.infohash,
  ]);
});

it("names the torrents so that Riven's ranking, with the profiles it seeds, keeps only the ranked ones", async ({
  seededMovie,
  services: { rankingProfileService, settingsService },
  torrentioStreams,
}) => {
  invalidateRankingEngine();

  onTestFinished(() => {
    invalidateRankingEngine();
  });

  // Seeds the ranking profiles as a reset does, from a legacy ranking config that doesn't exist
  await syncRankingProfiles({
    rankingProfileService,
    settingsService,
    legacyConfigPath: path.join(tmpdir(), randomUUID(), "ranking.json"),
  });

  const ranked = await rankStreams({
    rtn: await getRankingEngine({
      rankingProfileService,
      settingsService,
      environment: {},
    }),
    item: seededMovie,
    streams: torrentioStreams.map(({ infoHash, title }) => {
      // Torrentio puts the torrent's name on the stream title's first line
      const [rawTitle = ""] = title.split("\n");

      return { infoHash, rawTitle, parsedData: parse(rawTitle) };
    }),
  });

  expect(new Set(ranked.map(({ hash }) => hash))).toStrictEqual(
    new Set(manualScrape.rankedTorrents.map(({ infohash }) => infohash)),
  );
});

it.for(manualScrape.rankedTorrents)(
  "caches $fileName on StremThru, with a file Riven maps as the movie",
  async ({ infohash, fileName }) => {
    const response = await fetch(`${stremThruTorz}/check?hash=${infohash}`, {
      headers: { "x-stremthru-store-name": "torbox" },
    });
    const { data } = (await response.json()) as {
      data: { items: { hash: string; status: string; files: DebridFile[] }[] };
    };
    const [cached] = data.items;

    expect(cached).toMatchObject({
      hash: infohash,
      status: "cached",
      files: [expect.objectContaining({ name: fileName })],
    });
    expect.assert(cached);
    expect(Object.values(mapItemsToFiles(cached.files).movies)).toStrictEqual(
      cached.files,
    );
  },
);

it("holds the selected torrent's add-magnet response until the gate is released", async () => {
  const response = fetch(stremThruTorz, {
    method: "POST",
    headers: { "x-stremthru-store-name": "torbox" },
    body: JSON.stringify({ link: selectedTorrent.infohash }),
  });

  await expect(settledValue(response)).resolves.toBe(held);

  gates.release(manualScrape.downloadGateKey);

  const added = await response;

  await expect(added.json()).resolves.toMatchObject({
    data: {
      id: `e2e-${selectedTorrent.infohash}`,
      status: "downloaded",
      files: [
        expect.objectContaining({
          name: selectedTorrent.fileName,
          link: expect.stringContaining(selectedTorrent.infohash),
        }),
      ],
    },
  });
});
