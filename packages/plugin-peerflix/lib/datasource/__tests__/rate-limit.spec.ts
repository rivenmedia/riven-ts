import { Movie } from "@repo/util-plugin-sdk/dto/entities";

import { expect, vi } from "vitest";

import { it } from "../../__tests__/peerflix.test-context.ts";
import { PeerflixAPI } from "../peerflix.datasource.ts";

it("paces Peerflix requests to avoid exhausting the addon's quota", ({
  dataSourceMap,
}) => {
  const api = dataSourceMap.get(PeerflixAPI);

  expect((api as unknown as { concurrency: number }).concurrency).toBe(1);
  expect(
    (api as unknown as { rateLimiterOptions: unknown }).rateLimiterOptions,
  ).toStrictEqual({ max: 1, duration: 3_000 });
});

it("pauses the queue when the addon answers 429 without Retry-After", async ({
  dataSourceMap,
}) => {
  const api = dataSourceMap.get(PeerflixAPI);
  const rateLimit = vi
    .spyOn(api.queue, "rateLimit")
    .mockResolvedValue(undefined);
  const get = vi.spyOn(api, "get");

  const didEncounterRateLimit = (
    api as unknown as {
      didEncounterRateLimit: (
        request: unknown,
        response: { url: string },
        waitMs: number,
      ) => Promise<void>;
    }
  ).didEncounterRateLimit.bind(api);

  await expect(
    didEncounterRateLimit(
      {},
      { url: "https://peerflix.example/stream" },
      10_000,
    ),
  ).resolves.toBeUndefined();

  expect(rateLimit).toHaveBeenCalledWith(60_000);

  const movie = new Movie();

  movie.imdbId = "tt0133093";
  movie.fullTitle = "The Matrix";

  await expect(api.scrape({ item: movie } as never)).resolves.toStrictEqual({});
  expect(get).not.toHaveBeenCalled();
});
