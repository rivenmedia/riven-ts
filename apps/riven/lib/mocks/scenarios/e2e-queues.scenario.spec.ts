// oxlint-disable sonarjs/no-clear-text-protocols -- `.invalid` hosts never resolve, and MSW answers these requests in-process
import { plugin as torrentioPlugin } from "@repo/plugin-torrentio";
import { journeyFixtures } from "@repo/util-e2e";

import { setTimeout } from "node:timers/promises";
import { expect, vi } from "vitest";

import { it as baseIt } from "#__tests__/test-context.ts";
import { gates } from "#mocks/utilities/gates.ts";

import { e2eQueuesScenario } from "./e2e-queues.scenario.ts";

const { queues, movieRequest } = journeyFixtures;

const it = baseIt
  .extend("scenarioHandlers", { auto: true }, ({ server }, { onCleanup }) => {
    server.use(...(e2eQueuesScenario.handlers ?? []));

    // Releases any Torrentio request a test leaves held
    onCleanup(() => {
      gates.clear();
      gates.reopen();
    });
  })
  .extend("requestTorrentioStreams", () => async () => {
    // The URL Riven's Torrentio plugin requests, with its default filter
    const { filter } = torrentioPlugin.settingsSchema.parse({});

    expect.assert(typeof filter === "string");

    return fetch(
      `https://torrentio.strem.fun/${filter}/stream/movie/${queues.movie.imdbId}.json`,
    );
  })
  .extend(
    "requestSubtitles",
    () => async (tmdbId: number) =>
      fetch(
        `https://api.subdl.com/api/v1/subtitles?type=movie&subs_per_page=30&tmdb_id=${tmdbId.toString()}&api_key=e2e-subdl-key`,
      ),
  );

/** Settles with `held` if the promise is still pending after a short wait */
const held = Symbol("held");
const settledValue = async (promise: Promise<unknown>) =>
  Promise.race([promise, setTimeout(50, held)]);

it("has no environment data, so it can run in test mode", () => {
  expect(e2eQueuesScenario.environmentData).toBeUndefined();
});

it("holds the Torrentio response until the queues gate is released", async ({
  requestTorrentioStreams,
}) => {
  const wait = vi.spyOn(gates, "wait");
  const response = requestTorrentioStreams();

  await vi.waitFor(() => {
    expect(wait).toHaveBeenCalledWith(queues.scrapeGateKey);
  });

  // The movie request journey's gate doesn't release it
  gates.release(movieRequest.scrapeGateKey);

  await expect(settledValue(response)).resolves.toBe(held);

  gates.release(queues.scrapeGateKey);

  const streams = await response;

  await expect(streams.json()).resolves.toMatchObject({
    streams: [expect.objectContaining({ infoHash: movieRequest.infohash })],
  });
});

it("answers the held Torrentio request with no streams once the gates are cleared, so the scrape ends without a retry", async ({
  requestTorrentioStreams,
}) => {
  const wait = vi.spyOn(gates, "wait");
  const response = requestTorrentioStreams();

  await vi.waitFor(() => {
    expect(wait).toHaveBeenCalledWith(queues.scrapeGateKey);
  });

  gates.clear();

  const streams = await response;

  await expect(streams.json()).resolves.toStrictEqual({ streams: [] });
});

it("finds no torrents on Comet", async () => {
  const response = await fetch(
    `http://comet.e2e.invalid/stream/movie/${queues.movie.imdbId}.json`,
  );

  await expect(response.json()).resolves.toStrictEqual({ streams: [] });
});

it("adds the torrent to StremThru without holding the download", async () => {
  const response = fetch("http://stremthru.e2e.invalid/v0/store/torz", {
    method: "POST",
    headers: { "x-stremthru-store-name": "torbox" },
    body: JSON.stringify({ link: movieRequest.infohash }),
  });

  await expect(settledValue(response)).resolves.not.toBe(held);

  const added = await response;

  await expect(added.json()).resolves.toMatchObject({
    data: {
      status: "downloaded",
      files: [expect.objectContaining({ name: movieRequest.fileName })],
    },
  });
});

it("fails SubDL's subtitle search for the movie, which SubDL's subtitle job fails on", async ({
  requestSubtitles,
}) => {
  const response = await requestSubtitles(queues.movie.tmdbId);

  // SubDL's plugin throws on an unsuccessful search, rather than finding no subtitles
  await expect(response.json()).resolves.toStrictEqual({
    status: false,
    error: expect.any(String),
  });
});

it("answers SubDL's subtitle search for any other item as the baseline does", async ({
  requestSubtitles,
}) => {
  // The item SubDL's plugin validates its API key with
  const response = await requestSubtitles(27_205);

  await expect(response.json()).resolves.toMatchObject({ status: true });
});
