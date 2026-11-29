import { plugin as stremThruPlugin } from "@repo/plugin-stremthru";
import { plugin as subdlPlugin } from "@repo/plugin-subdl";
import { plugin as torrentioPlugin } from "@repo/plugin-torrentio";
import { journeyFixtures } from "@repo/util-e2e";
import { Movie } from "@repo/util-plugin-sdk/dto/entities";

import { randomUUID } from "node:crypto";
import { expect, vi } from "vitest";

import { gates } from "#mocks/utilities/gates.ts";

import { e2eQueuesScenario } from "../e2e-queues.scenario.ts";
import { it as hookIt } from "./plugin-hook-test-context.ts";

const { queues, movieRequest } = journeyFixtures;

const it = hookIt
  .extend("scenarioHandlers", { auto: true }, ({ server }, { onCleanup }) => {
    server.use(...(e2eQueuesScenario.handlers ?? []));

    // Releases any Torrentio request a test leaves held
    onCleanup(() => {
      gates.clear();
      gates.reopen();
    });
  })
  .extend("movie", () => {
    const movie = new Movie();

    movie.id = randomUUID();
    movie.title = queues.movie.title;
    movie.fullTitle = queues.movie.title;
    movie.tmdbId = queues.movie.tmdbId.toString();
    movie.imdbId = queues.movie.imdbId;

    return movie;
  });

it("scrapes the torrent with Torrentio once the queues gate is released", async ({
  createHookContext,
  movie,
}) => {
  const hook = torrentioPlugin.hooks["riven.media-item.scrape.requested"];

  expect.assert(hook);

  const wait = vi.spyOn(gates, "wait");
  const scrape = hook({
    ...createHookContext(torrentioPlugin),
    event: { item: movie },
  });

  await vi.waitFor(() => {
    expect(wait).toHaveBeenCalledWith(queues.scrapeGateKey);
  });

  gates.release(queues.scrapeGateKey);

  await expect(scrape).resolves.toMatchObject({
    id: movie.id,
    results: { [movieRequest.infohash]: expect.any(String) },
  });
});

it("downloads the torrent from StremThru without waiting on a gate", async ({
  createHookContext,
}) => {
  const hook = stremThruPlugin.hooks["riven.media-item.download.requested"];

  expect.assert(hook);

  await expect(
    hook({
      ...createHookContext(stremThruPlugin),
      event: { infoHash: movieRequest.infohash, provider: "torbox" },
    }),
  ).resolves.toMatchObject({ success: true });
});

it("fails SubDL's subtitle request for the movie, so its subtitle job fails", async ({
  createHookContext,
  movie,
}) => {
  const hook = subdlPlugin.hooks["riven.media-item.subtitle.requested"];

  expect.assert(hook);

  await expect(
    hook({ ...createHookContext(subdlPlugin), event: { item: movie } }),
  ).rejects.toThrow("Subtitle search failed");
});
