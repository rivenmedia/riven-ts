import { Movie, Season } from "@repo/util-plugin-sdk/dto/entities";

import { HttpResponse, http } from "msw/http";
import assert from "node:assert";
import { expect } from "vitest";

import { it as baseIt } from "../__tests__/peerflix.test-context.ts";
import { plugin } from "../index.ts";
import { PeerflixAPI } from "./peerflix.datasource.ts";

const HASH_A = "a".repeat(40);
const HASH_B = "b".repeat(40);

const it = baseIt
  .extend("createMovie", () => (imdbId: string | null = "tt0133093") => {
    const movie = new Movie();

    movie.imdbId = imdbId;
    movie.fullTitle = "The Matrix";

    return movie;
  })
  .extend("createSeason", () => (imdbId: string | null = "tt0944947") => {
    const season = new Season();

    season.imdbId = imdbId;
    season.number = 2;

    return season;
  })
  .extend(
    "streamsHandler",
    () =>
      (streams, requestedPaths = []) =>
        http.get(
          "https://peerflix.example/enc_test/stream/*",
          ({ request }) => {
            requestedPaths.push(
              decodeURIComponent(new URL(request.url).pathname),
            );

            return HttpResponse.json({ streams });
          },
        ),
  );

it("returns the first line of each stream title keyed by its info hash", async ({
  createMovie,
  streamsHandler,
  server,
  dataSourceMap,
}) => {
  server.use(
    streamsHandler([
      {
        title: "The.Matrix.1999.1080p.BluRay\n👤 25 💾 2 GB 🌐 Peerflix",
        infoHash: HASH_A,
      },
      {
        title: "Cached stream",
        url: "https://peerflix.example/cached",
      },
      {
        infoHash: HASH_B,
      },
    ]),
  );

  const torrents = await dataSourceMap
    .get(PeerflixAPI)
    .scrape({ item: createMovie() });

  expect(torrents).toStrictEqual({
    [HASH_A]: "The.Matrix.1999.1080p.BluRay",
  });
});

it("requests season streams with the Stremio series id", async ({
  createSeason,
  streamsHandler,
  server,
  dataSourceMap,
}) => {
  const requestedPaths: string[] = [];

  server.use(streamsHandler([], requestedPaths));

  await dataSourceMap.get(PeerflixAPI).scrape({ item: createSeason() });

  expect(requestedPaths).toStrictEqual([
    "/enc_test/stream/series/tt0944947:2:1.json",
  ]);
});

it("does not request streams when the item has no IMDB id", async ({
  createMovie,
  streamsHandler,
  server,
  dataSourceMap,
}) => {
  const requestedPaths: string[] = [];

  server.use(streamsHandler([], requestedPaths));

  const torrents = await dataSourceMap
    .get(PeerflixAPI)
    .scrape({ item: createMovie(null) });

  expect(torrents).toStrictEqual({});
  expect(requestedPaths).toStrictEqual([]);
});

it("returns an empty object when the request fails", async ({
  createMovie,
  server,
  dataSourceMap,
}) => {
  server.use(
    http.get("https://peerflix.example/enc_test/stream/*", () =>
      HttpResponse.json(null, { status: 500 }),
    ),
  );

  const torrents = await dataSourceMap
    .get(PeerflixAPI)
    .scrape({ item: createMovie() });

  expect(torrents).toStrictEqual({});
});

it("returns the scraped results from the scrape hook", async ({
  createMovie,
  dataSourceMap,
  logger,
  server,
  settings,
  streamsHandler,
}) => {
  server.use(
    streamsHandler([
      {
        title: "The.Matrix.1999.1080p.BluRay\n👤 25 💾 2 GB 🌐 Peerflix",
        infoHash: HASH_A,
      },
    ]),
  );

  const movie = createMovie();
  const hook = plugin.hooks["riven.media-item.scrape.requested"];

  assert.ok(hook);

  const result = await hook({
    dataSources: dataSourceMap,
    event: { item: movie },
    logger,
    settings,
  });

  expect(result).toStrictEqual({
    id: movie.id,
    results: { [HASH_A]: "The.Matrix.1999.1080p.BluRay" },
  });
});
